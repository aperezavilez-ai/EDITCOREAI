"use strict";

const { normalizeProviderDefinition } = require("./provider-contract");
const { sanitizeMessagesToolArguments, sanitizeToolCallArguments, safeParseToolArguments } = require("../agent-parser");
const { resolveFactualTemperature } = require("./anti-hallucination-policy");

const GATEWAY_TIMEOUT_USER_MESSAGE =
  "La respuesta tardó demasiado tiempo. Intenta reducir el alcance de la solicitud.";

// Timeout por defecto del proveedor.
// Se mantiene en 300_000 (5 min) para modelos complejos y tareas pesadas.
const DEFAULT_PROVIDER_TIMEOUT_MS = 300_000;

function isGatewayHtmlBody(value = "") {
  const text = String(value || "").trim();
  if (!text) return false;
  return /^<!DOCTYPE\s+html/i.test(text)
    || /^<html[\s>]/i.test(text)
    || /cloudflare|error code 524|gateway time-?out|524:\s*a timeout occurred/i.test(text);
}

function createGatewayTimeoutError(status = 524, detail = "") {
  const err = new Error(GATEWAY_TIMEOUT_USER_MESSAGE);
  err.status = Number(status) || 524;
  err.code = "PROVIDER_GATEWAY_TIMEOUT";
  err.detail = String(detail || "").slice(0, 240);
  return err;
}

async function assertNotGatewayTimeoutResponse(response) {
  const status = Number(response?.status || 0);
  const contentType = String(response?.headers?.get?.("content-type") || "").toLowerCase();
  if (status === 524 || contentType.includes("text/html")) {
    const body = await response.text().catch(() => "");
    if (status === 524 || isGatewayHtmlBody(body) || contentType.includes("text/html")) {
      throw createGatewayTimeoutError(status || 524, body.slice(0, 200));
    }
  }
  return null;
}

async function parseProviderJsonOrThrow(response) {
  const status = Number(response?.status || 0);
  const contentType = String(response?.headers?.get?.("content-type") || "").toLowerCase();
  let raw = "";
  if (typeof response?.text === "function") {
    raw = await response.text().catch(() => "");
  } else if (typeof response?.json === "function") {
    try {
      const parsed = await response.json();
      if (!response?.ok) {
        throw createProviderHttpError(status || 500, parsed?.error?.message || parsed?.message || `HTTP ${status}`);
      }
      return { status, data: parsed, ok: true };
    } catch (err) {
      if (err?.status || err?.isProviderHttpError) throw err;
      raw = "";
    }
  } else if (response?.body) {
    raw = String(response.body);
  }
  if (status === 524 || contentType.includes("text/html") || isGatewayHtmlBody(raw)) {
    throw createGatewayTimeoutError(status || 524, raw.slice(0, 200));
  }
  let data = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      if (isGatewayHtmlBody(raw) || /timeout|524/i.test(raw)) {
        throw createGatewayTimeoutError(status || 524, raw.slice(0, 200));
      }
      data = { message: raw.slice(0, 300) };
    }
  }
  if (!response?.ok) {
    let rawMsg = data?.error?.message || data?.message || raw || `HTTP ${status}`;
    const providerRaw = String(rawMsg).slice(0, 500);
    // [EDITCORE-INTEGRAL-B6] El código del proxy (p. ej. NO_SESSION,
    // TOO_MANY_REQUESTS) y Retry-After SOBREVIVEN al parseo: antes el
    // sanitizador recibía solo el texto y un 401 NO_SESSION salía como
    // «revisa tu API key», pisando el mensaje accionable del proxy.
    const providerCode = String(data?.error?.code || data?.code || "").trim().toUpperCase();
    let retryAfterMs = null;
    try {
      const { parseRetryAfterMs } = require("./http-error-taxonomy");
      retryAfterMs = parseRetryAfterMs(response?.headers) || parseRetryAfterMs(rawMsg);
    } catch { /* ignore */ }
    try {
      const { sanitizeChatProviderError } = require("./chat-error-sanitize");
      rawMsg = sanitizeChatProviderError(rawMsg, { status, code: providerCode || undefined });
    } catch { /* ignore */ }
    const err = Object.assign(new Error(rawMsg), { status, providerRaw, ...(providerCode ? { providerCode } : {}), ...(providerCode === "NO_SESSION" || providerCode === "SESSION_EXPIRED" || providerCode === "TOO_MANY_REQUESTS" ? { code: providerCode } : {}), ...(retryAfterMs != null ? { retryAfterMs } : {}) });
    if (status === 524 || isGatewayHtmlBody(String(err.message || ""))) {
      throw createGatewayTimeoutError(status || 524, err.message);
    }
    if (/unexpected token|invalid json|malformed/i.test(String(err.message || ""))) err.code = "MALFORMED_TOOL_JSON";
    throw err;
  }
  return data;
}

function usage(raw = {}) {
  const cacheRead = Number(raw.cache_read_input_tokens || raw.cached_input_tokens || raw.cached_tokens || raw.prompt_tokens_details?.cached_tokens || raw.provider_cache_read_tokens || 0);
  const cacheWrite = Number(raw.cache_creation_input_tokens || raw.cache_creation?.input_tokens || 0);
  return {
    ...raw,
    inputTokens: Number(raw.prompt_tokens || raw.input_tokens || raw.promptTokenCount || 0),
    outputTokens: Number(raw.completion_tokens || raw.output_tokens || raw.candidatesTokenCount || 0),
    cachedInputTokens: cacheRead,
    provider_cache_read_tokens: cacheRead,
    cache_read_input_tokens: cacheRead,
    cache_creation_input_tokens: cacheWrite,
    reasoningTokens: Number(raw.reasoning_tokens || raw.completion_tokens_details?.reasoning_tokens || 0),
    totalTokens: Number(raw.total_tokens || raw.totalTokenCount || 0),
  };
}

// [EDITCORE-V500-A4] Breakpoints de caché DONDE SÍ SE LEEN: se marca el
// system (estable por modo+proyecto) y el ÚLTIMO mensaje del historial
// ya enviado (el prefijo creciente: system + historial es exactamente
// lo que la próxima llamada repite byte a byte). El breakpoint
// «rolling» sobre el mensaje en curso se RETIRA: en el paso siguiente
// el último mensaje es otro, así que la entrada escrita nunca era el
// prefijo marcado después — se escribía caché que jamás se leía.
// El llamador que conoce la frontera historial/turno (el kernel) pasa
// options.prefixEndIndex; sin ese dato se conserva el legacy mínimo
// (system + primer user) para las rutas que no conocen la frontera.
function withCacheControl(messages, options = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const prefixEnd = Number.isInteger(options?.prefixEndIndex) ? options.prefixEndIndex : -1;
  let legacyFirstUser = -1;
  if (prefixEnd < 0) {
    for (let i = 0; i < Math.min(2, list.length); i += 1) {
      if (list[i]?.role === "user") { legacyFirstUser = i; break; }
    }
  }
  return list.map((msg, idx) => {
    if (!msg || typeof msg !== "object") return msg;
    const marked = msg.role === "system" || idx === prefixEnd || idx === legacyFirstUser;
    if (!marked) return msg;
    if (typeof msg.content === "string" && msg.content) {
      return { ...msg, content: [{ type: "text", text: msg.content, cache_control: { type: "ephemeral" } }] };
    }
    if (Array.isArray(msg.content) && msg.content.length) {
      const parts = msg.content.slice();
      const last = parts[parts.length - 1];
      if (last && typeof last === "object") {
        parts[parts.length - 1] = { ...last, cache_control: { type: "ephemeral" } };
        return { ...msg, content: parts };
      }
    }
    return msg;
  });
}

function normalizeToolCallsOut(toolCalls = []) {
  return (Array.isArray(toolCalls) ? toolCalls : [])
    .filter((call) => call?.function?.name || call?.name)
    .map((call, index) => {
      const fn = call.function || call;
      const rawArgs = fn.arguments ?? fn.input ?? "{}";
      const sanitized = sanitizeToolCallArguments(rawArgs);
      // [EDITCORE-INTEGRAL-B6] Argumentos TRUNCADOS detectables: si el
      // JSON crudo no parsea y el saneado cae a «{}» habiendo contenido
      // real, la llamada queda MARCADA (argumentsTruncated) en vez de
      // disfrazarse de llamada válida sin argumentos: el orquestador
      // la rechaza con error explícito y la herramienta NO corre.
      let argumentsTruncated = call?.argumentsTruncated === true || fn?.argumentsTruncated === true;
      if (!argumentsTruncated && typeof rawArgs === "string") {
        const rawTrim = rawArgs.trim();
        if (rawTrim && rawTrim !== "{}" && sanitized === "{}") {
          try { JSON.parse(rawTrim); } catch { argumentsTruncated = true; }
        }
      }
      if (sanitized === "{}" && rawArgs !== null && rawArgs !== undefined) {
        const raw = typeof rawArgs === "string" ? rawArgs.trim() : String(rawArgs ?? "").trim();
        if (raw && raw !== "{}" && raw.length > 10 && !raw.startsWith("{")) {
          const err = Object.assign(
            new Error(`MALFORMED_TOOL_JSON: tool "${fn.name}" arguments no son JSON válido: ${raw.slice(0, 120)}`),
            { code: "MALFORMED_TOOL_JSON" }
          );
          throw err;
        }
      }
      return {
        id: call.id || `call_${fn.name || "tool"}_${index}`,
        type: "function",
        ...(argumentsTruncated ? { argumentsTruncated: true } : {}),
        function: {
          name: String(fn.name || ""),
          arguments: sanitized,
          ...(argumentsTruncated ? { argumentsTruncated: true } : {}),
        },
      };
    });
}

function normalizeForAnthropic(messages) {
  let convertPart = null;
  try {
    convertPart = require("./vision-intake").convertContentPartForAnthropic;
  } catch { /* optional */ }
  const result = [];
  for (const msg of sanitizeMessagesToolArguments(messages)) {
    if (msg.role === "system") continue;
    if (msg.role === "assistant" && Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      const content = [];
      if (msg.content) {
        if (Array.isArray(msg.content)) {
          for (const part of msg.content) {
            content.push(convertPart ? convertPart(part) : part);
          }
        } else {
          content.push({ type: "text", text: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content) });
        }
      }
      for (const call of msg.tool_calls) {
        const fn = call.function || call;
        let input = fn.arguments || fn.input || {};
        if (typeof input === "string") input = safeParseToolArguments(input);
        if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
        content.push({ type: "tool_use", id: call.id || `call_${fn.name}`, name: fn.name, input });
      }
      result.push({ role: "assistant", content });
    } else if (msg.role === "tool") {
      result.push({ role: "user", content: [{ type: "tool_result", tool_use_id: msg.tool_call_id, content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content) }] });
    } else if (Array.isArray(msg.content) && convertPart) {
      result.push({ ...msg, content: msg.content.map(convertPart) });
    } else {
      result.push(msg);
    }
  }
  return result;
}

function normalizeForGemini(messages) {
  let convertPart = null;
  try {
    convertPart = require("./vision-intake").convertContentPartForGemini;
  } catch { /* optional */ }
  return sanitizeMessagesToolArguments(messages).filter((item) => item.role !== "system").map((item) => {
    if (item.role === "tool") {
      let response = item.content;
      try { response = JSON.parse(String(item.content || "{}")); } catch { response = { content: String(item.content || "") }; }
      return { role: "user", parts: [{ functionResponse: { name: item.name || item.tool_name || "tool", response } }] };
    }
    const parts = [];
    if (Array.isArray(item.content)) {
      for (const part of item.content) {
        const converted = convertPart ? convertPart(part) : null;
        if (converted) parts.push(converted);
        else if (part?.type === "text" || part?.text) parts.push({ text: String(part.text || "") });
      }
    } else if (item.content) {
      parts.push({ text: typeof item.content === "string" ? item.content : JSON.stringify(item.content) });
    }
    for (const call of Array.isArray(item.tool_calls) ? item.tool_calls : []) {
      const fn = call.function || call;
      let args = fn.arguments || fn.input || {};
      if (typeof args === "string") args = safeParseToolArguments(args);
      if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
      parts.push({ functionCall: { name: fn.name, args } });
    }
    return { role: item.role === "assistant" ? "model" : "user", parts };
  });
}

function deltaText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => typeof part === "string" ? part : String(part?.text || "")).join("");
}

/**
 * 🔧 PARCHE: extrae el motivo del abort con código claro.
 * Antes, AbortSignal.timeout() (DOMException) NO es instanceof Error →
 * quedaba como "Solicitud cancelada." y el catch superior no lo detectaba.
 */
function abortReasonToError(signal, fallbackMessage) {
  const r = signal?.reason;
  if (r instanceof Error) return r;
  if (r && typeof r === "object") {
    const isTimeout = r.name === "TimeoutError";
    const err = new Error(isTimeout ? "PROVIDER_TIMEOUT" : (r.message || fallbackMessage));
    if (isTimeout) err.code = "PROVIDER_TIMEOUT";
    return err;
  }
  return new Error(fallbackMessage);
}

/**
 * Plazo por inactividad para una consulta al proveedor: corta solo si pasan idleMs sin recibir nada
 * (los modelos que razonan, como Opus, pueden pensar minutos mandando datos sin texto visible).
 * maxTotalMs es el tope absoluto. touch() reinicia el plazo; clear() libera los timers.
 */
function createIdleTimeout(idleMs, maxTotalMs = 0) {
  const idle = Number(idleMs) || 0;
  const total = Number(maxTotalMs) || 0;
  if (idle <= 0 && total <= 0) return { signal: undefined, touch() {}, clear() {} };
  const controller = new AbortController();
  const timeoutError = (message) => {
    const err = new Error(message);
    err.name = "TimeoutError";
    err.code = "PROVIDER_TIMEOUT";
    return err;
  };
  let idleTimer = null;
  const totalTimer = total > 0
    ? setTimeout(() => controller.abort(timeoutError("PROVIDER_TIMEOUT")), total)
    : null;
  const touch = () => {
    if (idle <= 0 || controller.signal.aborted) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(timeoutError("PROVIDER_TIMEOUT")), idle);
  };
  touch();
  return {
    signal: controller.signal,
    touch,
    clear() {
      if (idleTimer) clearTimeout(idleTimer);
      if (totalTimer) clearTimeout(totalTimer);
    },
  };
}

async function readOpenAiStream(response, onTextDelta, signal, onActivity, onFirstChunk) {
  const reader = response.body?.getReader?.();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let pending = "";
  let text = "";
  let streamUsage = {};
  // [FASE 3 · PUNTO 1] Primer token: aviso único al procesar el
  // primer delta REAL (texto, razonamiento o llamada a
  // herramienta); un delta de puro rol/metadatos no cuenta.
  let firstChunkFired = false;
  const fireFirstChunk = () => {
    if (firstChunkFired) return;
    firstChunkFired = true;
    try { onFirstChunk?.(); } catch { /* ignore */ }
  };
  const toolCalls = new Map();
  const toolCallKeyByIndex = new Map();
  const onAbort = () => {
    try { reader.cancel("aborted"); } catch { /* ignore */ }
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  // [EDITCORE-INTEGRAL-B6] Parcial NUNCA completo: se registra si el
  // stream cerró con [DONE], si llegó un marco de error del proxy
  // (data: {"error":{...}}) y si se procesó contenido real. Un EOF
  // sin [DONE] con contenido = respuesta PARCIAL, declarada como tal.
  let sawDone = false;
  let streamError = null;
  let sawContent = false;
  let finishReason = null;
  const consume = (chunk, flush = false) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = flush ? "" : (lines.pop() || "");
    for (const line of lines) {
      const value = line.trim();
      if (value === "data: [DONE]") { sawDone = true; continue; }
      if (!value.startsWith("data:")) continue;
      let data;
      try { data = JSON.parse(value.slice(5).trim()); } catch { continue; }
      if (data?.error) {
        streamError = {
          code: String(data.error.code || "UPSTREAM_STREAM_CUT"),
          message: String(data.error.message || "El proveedor cortó la respuesta."),
          partial: data.error.partial === true || data.partial === true,
        };
        continue;
      }
      if (data?.usage) streamUsage = data.usage;
      const fr = data?.choices?.[0]?.finish_reason;
      if (fr) finishReason = String(fr);
      const delta = data?.choices?.[0]?.delta || data?.choices?.[0]?.message || {};
      const reasoning = delta.reasoning || delta.reasoning_content || delta.thought || "";
      if (reasoning) {
        fireFirstChunk();
        try { onTextDelta?.(reasoning, { reasoning: true }); } catch { /* ignore */ }
      }
      const content = deltaText(delta.content ?? data?.choices?.[0]?.text);
      if (content) {
        fireFirstChunk();
        text += content;
        try { onTextDelta?.(content); } catch { /* ignore */ }
      }
      if ((delta.tool_calls || []).length || delta.function_call) fireFirstChunk();
      for (const call of delta.tool_calls || []) {
        const index = Number(call.index) || 0;
        const key = call.id ? `id:${call.id}` : (toolCallKeyByIndex.get(index) || `index:${index}`);
        if (call.id) toolCallKeyByIndex.set(index, key);
        const current = toolCalls.get(key) || { id: "", type: "function", function: { name: "", arguments: "" } };
        if (call.id) current.id = call.id;
        if (call.function?.name) current.function.name += call.function.name;
        if (call.function?.arguments) current.function.arguments += call.function.arguments;
        toolCalls.set(key, current);
      }
      if (delta.function_call?.name || delta.function_call?.arguments) {
        const key = "legacy:0";
        const current = toolCalls.get(key) || { id: "legacy-stream-0", type: "function", function: { name: "", arguments: "" } };
        current.function.name += delta.function_call?.name || "";
        current.function.arguments += delta.function_call?.arguments || "";
        toolCalls.set(key, current);
      }
    }
  };
  try {
    let done = false;
    while (!done) {
      if (signal?.aborted) {
        // 🔧 PARCHE: código correcto según motivo (TimeoutError → PROVIDER_TIMEOUT).
        throw abortReasonToError(signal, "Solicitud cancelada.");
      }
      const item = await reader.read();
      if (item.value?.length) { try { onActivity?.(); } catch { /* ignore */ } }
      done = item.done;
      consume(decoder.decode(item.value || new Uint8Array(), { stream: !done }), done);
    }
    if (signal?.aborted) throw abortReasonToError(signal, "Solicitud cancelada.");
    if (pending) consume("\n", true);
    // [EDITCORE-INTEGRAL-B6] partial: EOF sin [DONE], o marco de error
    // del proxy, con contenido ya procesado ⇒ la respuesta es parcial
    // y así viaja al provider/orquestador (sawContent interno: sirve
    // también para la guarda de no-reintento del provider).
    sawContent = Boolean(text) || toolCalls.size > 0;
    const partial = Boolean(streamError) || (!sawDone && sawContent);
    return { text, toolCalls: normalizeToolCallsOut([...toolCalls.values()].filter((call) => call.function.name)), usage: usage(streamUsage), partial, sawDone, sawContent, finishReason, ...(streamError ? { streamError } : {}) };
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

async function readAnthropicStream(response, onTextDelta, signal, onActivity, onFirstChunk) {
  const reader = response.body?.getReader?.();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let pending = "";
  let text = "";
  let streamUsage = {};
  // [FASE 3 · PUNTO 1] Primer token: aviso único al primer
  // bloque/delta real (texto o herramienta), igual que en
  // readOpenAiStream.
  let firstChunkFired = false;
  const fireFirstChunk = () => {
    if (firstChunkFired) return;
    firstChunkFired = true;
    try { onFirstChunk?.(); } catch { /* ignore */ }
  };
  const toolCalls = new Map();
  let currentToolId = "";
  const onAbort = () => {
    try { reader.cancel("aborted"); } catch { /* ignore */ }
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const consume = (chunk, flush = false) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = flush ? "" : (lines.pop() || "");
    for (const line of lines) {
      const value = line.trim();
      if (!value.startsWith("data:") || value === "data: [DONE]") continue;
      let data;
      try { data = JSON.parse(value.slice(5).trim()); } catch { continue; }
      const type = String(data?.type || "");
      if (type === "content_block_start" && data?.content_block?.type === "tool_use") {
        fireFirstChunk();
        currentToolId = String(data.content_block.id || `tool-${toolCalls.size}`);
        toolCalls.set(currentToolId, {
          id: currentToolId,
          type: "function",
          function: { name: String(data.content_block.name || ""), arguments: "" },
        });
      } else if (type === "content_block_delta") {
        const delta = data?.delta || {};
        if (delta.type === "text_delta" && delta.text) {
          fireFirstChunk();
          text += delta.text;
          try { onTextDelta?.(delta.text); } catch { /* ignore */ }
        } else if (delta.type === "input_json_delta" && delta.partial_json && currentToolId) {
          fireFirstChunk();
          const current = toolCalls.get(currentToolId);
          if (current) current.function.arguments += delta.partial_json;
        } else if (typeof delta.text === "string" && delta.text) {
          fireFirstChunk();
          text += delta.text;
          try { onTextDelta?.(delta.text); } catch { /* ignore */ }
        }
      } else if (type === "message_delta" && data?.usage) {
        streamUsage = { ...streamUsage, ...data.usage };
      } else if (type === "message_start" && data?.message?.usage) {
        streamUsage = { ...streamUsage, ...data.message.usage };
      }
    }
  };
  try {
    let done = false;
    while (!done) {
      if (signal?.aborted) {
        // 🔧 PARCHE: mismo fix que readOpenAiStream.
        throw abortReasonToError(signal, "Solicitud cancelada.");
      }
      const item = await reader.read();
      if (item.value?.length) { try { onActivity?.(); } catch { /* ignore */ } }
      done = item.done;
      consume(decoder.decode(item.value || new Uint8Array(), { stream: !done }), done);
    }
    if (signal?.aborted) throw abortReasonToError(signal, "Solicitud cancelada.");
    if (pending) consume("\n", true);
    return {
      text,
      toolCalls: normalizeToolCallsOut([...toolCalls.values()].filter((call) => call.function.name)),
      usage: usage(streamUsage),
    };
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

function adapterFor(definition) {
  if (definition.kind === "openai-compatible" || definition.kind === "ollama") {
    return async (input) => {
      const base = definition.baseUrl.replace(/\/+$/, "");
      const safeMessages = sanitizeMessagesToolArguments(input.messages || []);
      const messages = definition.kind === "openai-compatible" ? withCacheControl(safeMessages) : safeMessages;
      const wantStream = input.stream !== false;
      const response = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.apiKey || "ollama"}`, "x-api-key": input.apiKey || "" },
        body: JSON.stringify({
          model: input.model,
          messages,
          temperature: resolveFactualTemperature(input.temperature),
          stream: wantStream,
          ...(wantStream ? { stream_options: { include_usage: true } } : {}),
          ...(input.tools?.length ? { tools: input.tools } : {}),
        }),
        signal: input.signal,
      });
      const contentType = response.headers?.get?.("content-type") || "";
      if (!response.ok) {
        await parseProviderJsonOrThrow(response);
      }
      if (wantStream && contentType.includes("text/event-stream")) {
        const streamed = await readOpenAiStream(response, input.onTextDelta, input.signal, input.onActivity, input.onFirstChunk);
        if (streamed) return { ...streamed, toolCalls: normalizeToolCallsOut(streamed.toolCalls) };
      }
      if (contentType.includes("text/html")) {
        const body = await response.text().catch(() => "");
        throw createGatewayTimeoutError(response.status || 524, body.slice(0, 200));
      }
      const data = await parseProviderJsonOrThrow(response);
      // Sin streaming: el primer token ES la respuesta completa.
      try { input.onFirstChunk?.(); } catch { /* ignore */ }
      const message = data?.choices?.[0]?.message || data?.message || {};
      const textContent = Array.isArray(message.content)
        ? message.content.map((part) => part.text || "").join("")
        : (message.content != null && message.content !== ""
          ? String(message.content)
          : String(message.reasoning || message.reasoning_content || data?.text || ""));
      if (input.onTextDelta && textContent) {
        try { input.onTextDelta(textContent); } catch { /* ignore */ }
      }
      const nativeToolCalls = message.tool_calls || data?.tool_calls || [];
      const legacyCall = message.function_call ? [{ id: `call_${message.function_call.name}_0`, type: "function", function: { name: message.function_call.name, arguments: message.function_call.arguments || "{}" } }] : [];
      return { text: textContent, toolCalls: normalizeToolCallsOut(nativeToolCalls.length ? nativeToolCalls : legacyCall), usage: usage(data.usage) };
    };
  }
  if (definition.kind === "anthropic") {
    return async (input) => {
      const systemContent = input.system || input.messages.find((item) => item.role === "system")?.content;
      const systemBlock = systemContent
        ? (Array.isArray(systemContent)
          ? systemContent
          : [{ type: "text", text: systemContent, cache_control: { type: "ephemeral" } }])
        : undefined;
      const wantStream = input.stream !== false;
      const response = await fetch(`${definition.baseUrl.replace(/\/+$/, "")}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": input.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "prompt-caching-2024-07-31",
          ...(wantStream ? { Accept: "text/event-stream" } : {}),
        },
        body: JSON.stringify({
          model: input.model,
          max_tokens: input.maxOutputTokens || 8192,
          temperature: resolveFactualTemperature(input.temperature),
          system: systemBlock,
          messages: normalizeForAnthropic(input.messages),
          stream: wantStream,
          ...(input.tools?.length
            ? { tools: input.tools.map((tool) => ({ name: tool.function.name, description: tool.function.description, input_schema: tool.function.parameters })) }
            : {}),
        }),
        signal: input.signal,
      });
      const contentType = String(response.headers?.get?.("content-type") || response.headers?.["content-type"] || "");
      if (!response.ok) {
        const data = await parseProviderJsonOrThrow(response);
        const err = Object.assign(new Error(data?.error?.message || data?.message || `HTTP ${response.status}`), { status: response.status });
        throw err;
      }
      if (wantStream && contentType.includes("text/event-stream")) {
        const streamed = await readAnthropicStream(response, input.onTextDelta, input.signal, input.onActivity, input.onFirstChunk);
        return streamed ? { ...streamed, toolCalls: normalizeToolCallsOut(streamed.toolCalls) } : streamed;
      }
      if (contentType.includes("text/html")) {
        const body = await response.text().catch(() => "");
        throw createGatewayTimeoutError(response.status || 524, body.slice(0, 200));
      }
      const data = await parseProviderJsonOrThrow(response);
      // Sin streaming: el primer token ES la respuesta completa.
      try { input.onFirstChunk?.(); } catch { /* ignore */ }
      const blocks = Array.isArray(data.content) ? data.content : [];
      const text = blocks.filter((part) => part.type === "text").map((part) => part.text || "").join("");
      if (wantStream && text) {
        try { input.onTextDelta?.(text); } catch { /* ignore */ }
      }
      return {
        text,
        toolCalls: normalizeToolCallsOut(blocks.filter((part) => part.type === "tool_use").map((part) => ({
          id: part.id,
          type: "function",
          function: { name: part.name, arguments: JSON.stringify(part.input || {}) },
        }))),
        usage: usage(data.usage),
      };
    };
  }
  if (definition.kind === "gemini") {
    return async (input) => {
      const endpoint = `${definition.baseUrl.replace(/\/+$/, "")}/models/${encodeURIComponent(input.model)}:generateContent?key=${encodeURIComponent(input.apiKey)}`;
      const contents = normalizeForGemini(input.messages);
      const system = input.system || input.messages.find((item) => item.role === "system")?.content;
      const tools = (input.tools || []).map((tool) => ({ name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters }));
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          generationConfig: { temperature: resolveFactualTemperature(input.temperature) },
          systemInstruction: system ? { parts: [{ text: typeof system === "string" ? system : JSON.stringify(system) }] } : undefined,
          ...(tools.length ? { tools: [{ functionDeclarations: tools }] } : {}),
        }),
        signal: input.signal,
      });
      const data = await parseProviderJsonOrThrow(response);
      // Sin streaming: el primer token ES la respuesta completa.
      try { input.onFirstChunk?.(); } catch { /* ignore */ }
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((part) => part.text || "").join("");
      if (typeof input.onTextDelta === "function" && text) {
        try { input.onTextDelta(text); } catch { /* ignore */ }
      }
      const toolCalls = parts.filter((part) => part.functionCall?.name).map((part, index) => ({ id: `gemini-${index}`, type: "function", function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args || {}) } }));
      return { text, toolCalls: normalizeToolCallsOut(toolCalls), usage: usage(data.usageMetadata) };
    };
  }
  throw new Error(`No existe adaptador para ${definition.kind}.`);
}

class AiCore {
  constructor({ metrics = async () => undefined } = {}) { this.providers = new Map(); this.metrics = metrics; }
  register(input) {
    const definition = normalizeProviderDefinition(input);
    this.providers.set(definition.id, { definition, complete: adapterFor(definition) });
    return definition;
  }
  list() { return [...this.providers.values()].map(({ definition }) => definition); }
  async complete(input = {}) {
    const item = this.providers.get(String(input.provider || input.providerKey || "").toLowerCase());
    if (!item) throw new Error(`Proveedor no registrado: ${input.provider || input.providerKey || ""}`);
    require("./platform-defaults").assertProviderAllowed(item.definition.baseUrl);
    const startedAt = Date.now();
    try {
      const result = await item.complete({
        ...input,
        messages: sanitizeMessagesToolArguments(input.messages || []),
        baseUrl: item.definition.baseUrl,
      });
      await this.metrics({ provider: item.definition.id, model: input.model, ok: true, latencyMs: Date.now() - startedAt, usage: result.usage });
      return {
        ...result,
        toolCalls: normalizeToolCallsOut(result.toolCalls),
        provider: item.definition.id,
        model: input.model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      await this.metrics({ provider: item.definition.id, model: input.model, ok: false, latencyMs: Date.now() - startedAt, error: String(error?.message || error) });
      const msg = String(error?.message || error || "");
      if (/cancelad|cancelled by the user|Detenido\.|Solicitud cancelada/i.test(msg)) throw error;
      if (
        error?.code === "PROVIDER_GATEWAY_TIMEOUT"
        || Number(error?.status) === 524
        || error?.name === "TimeoutError"
        || error?.code === "PROVIDER_TIMEOUT"
        || /timeout|gateway time-?out|cloudflare|API 524|<!DOCTYPE\s+html/i.test(msg)
      ) {
        throw createGatewayTimeoutError(error?.status || 524, msg);
      }
      throw error;
    }
  }
}

module.exports = {
  AiCore,
  normalizeForAnthropic,
  normalizeForGemini,
  withCacheControl,
  normalizeToolCallsOut,
  readOpenAiStream,
  createIdleTimeout,
  GATEWAY_TIMEOUT_USER_MESSAGE,
  DEFAULT_PROVIDER_TIMEOUT_MS,
  isGatewayHtmlBody,
  createGatewayTimeoutError,
  parseProviderJsonOrThrow,
};