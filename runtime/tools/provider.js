"use strict";

const {
  readOpenAiStream,
  GATEWAY_TIMEOUT_USER_MESSAGE,
  DEFAULT_PROVIDER_TIMEOUT_MS,
  isGatewayHtmlBody,
  createGatewayTimeoutError,
  parseProviderJsonOrThrow,
  withCacheControl,
  createIdleTimeout,
} = require("../ai-core");

const PROVIDER_MAX_TOTAL_MS = 10 * 60_000;
const { logProviderError } = require("../provider-error-log");
const { modelSupportsVision } = require("../vision-intake");
// [EDITCORE-INTEGRAL-B6] Taxonomía compartida (429/401) + Retry-After.
const { classifyHttpError, isNoSessionError, SESSION_EXPIRED_MESSAGE } = require("../http-error-taxonomy");

function messagesHaveImages(messages) {
  return (Array.isArray(messages) ? messages : []).some((m) =>
    Array.isArray(m?.content) && m.content.some((part) => part?.type === "image_url" || part?.type === "image"));
}

function normalizeUsage(raw = {}) {
  if (!raw || typeof raw !== "object") return null;
  return {
    input_tokens: Number(raw.input_tokens || raw.prompt_tokens || 0),
    output_tokens: Number(raw.output_tokens || raw.completion_tokens || 0),
    cache_read_input_tokens: Number(raw.cache_read_input_tokens || raw.prompt_tokens_details?.cached_tokens || raw.cached_tokens || 0),
    cache_creation_input_tokens: Number(raw.cache_creation_input_tokens || raw.cache_write_input_tokens || raw.cache_creation?.input_tokens || 0),
    cache_write_input_tokens: Number(raw.cache_write_input_tokens || raw.cache_creation_input_tokens || raw.cache_creation?.input_tokens || 0),
  };
}

function mergeAbortSignals(primary, secondary) {
  if (primary && secondary && typeof AbortSignal.any === "function") {
    return AbortSignal.any([primary, secondary]);
  }
  return primary || secondary || undefined;
}

function isTransientError(error) {
  if (!error) return false;
  if (error?.code === "AGENT_STEER" || error?.code === "ABORT_ERR") return false;
  // [EDITCORE-INTEGRAL-B6] Sesión expirada NO es transitoria (hay que
  // refrescar/re-login, no reintentar a ciegas) y el 429 se clasifica
  // con la taxonomía compartida: concurrencia = transitorio, cuota no.
  if (isNoSessionError(error)) return false;
  const status = Number(error?.status || 0);
  if (status === 429) return classifyHttpError({ error, status }).transient === true;
  if ([408, 425, 500, 502, 503, 504, 524].includes(status)) return true;
  const msg = String(error?.message || error || "").toLowerCase();
  return /timeout|time-?out|aborted|cloudflare|524|504|502|503|429|econnreset|etimedout|enotfound|fetch failed|socket|network|overloaded/i.test(msg);
}

const REJECTED_KEY_TTL_MS = 10 * 60_000;
const rejectedKeys = new Map();

function isRejectedKeyError(error) {
  return Number(error?.status || 0) === 401;
}

function keyRejected(apiKey, now = Date.now()) {
  const until = rejectedKeys.get(apiKey);
  if (!until) return false;
  if (until > now) return true;
  rejectedKeys.delete(apiKey);
  return false;
}

function orderProfiles(list, now = Date.now(), { vision = false } = {}) {
  const seen = new Set();
  const unique = list.filter((p) => {
    const id = `${p.apiBaseUrl}|${p.model}|${p.apiKey}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const rank = (p) => (keyRejected(p.apiKey, now) ? 2 : 0) + (vision && !modelSupportsVision(p.model) ? 1 : 0);
  return unique
    .map((p, index) => ({ p, index, r: rank(p) }))
    .sort((a, b) => a.r - b.r || a.index - b.index)
    .map((row) => row.p);
}

function providerLabel(host) {
  if (/meai/i.test(host)) return "ME AI";
  return "Otro proveedor";
}

function allProvidersFailedError(failures, lastError) {
  const byProvider = new Map();
  for (const f of failures) {
    const label = providerLabel(f.host);
    const prev = byProvider.get(label) || new Set();
    prev.add(f.status);
    byProvider.set(label, prev);
  }
  const parts = [...byProvider].map(([label, statuses]) => {
    if (statuses.has(401) || statuses.has(403)) return `${label}: clave rechazada, renuévala en Modelos`;
    if (statuses.has(402)) return `${label}: sin saldo`;
    return `${label}: no disponible ahora, reintenta en unos minutos`;
  });
  return Object.assign(new Error(`Ningún modelo respondió. ${parts.join(". ")}.`), {
    status: Number(lastError?.status || 0) || undefined,
    code: "ALL_PROVIDERS_FAILED",
  });
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error("Aborted"));
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason || new Error("Aborted"));
      }, { once: true });
    }
  });
}

async function callChatSingleAttempt({
  apiBaseUrl,
  apiKey,
  model,
  messages,
  tools,
  signal,
  toolChoice,
  timeoutMs = DEFAULT_PROVIDER_TIMEOUT_MS,
  stream = true,
  onTextDelta = null,
  // [v5.2.7 — tiempos] Tope de salida en el cable (tokens de
  // respuesta): el llamador lo fija por carril; 0/ausente = sin tope,
  // el comportamiento histórico.
  maxTokens = 0,
  // [EDITCORE-V500-A4] Índice del último mensaje del historial ya
  // enviado (frontera del prefijo cacheable); lo calcula el kernel.
  cachePrefixEndIndex = -1,
}) {
  require("../platform-defaults").assertProviderAllowed(apiBaseUrl);
  const url = `${String(apiBaseUrl || "").replace(/\/$/, "")}/chat/completions`;
  const wantStream = stream !== false;
  const safeMessages = Array.isArray(messages) ? messages : [];
  const cachedMessages = typeof withCacheControl === "function"
    ? withCacheControl(safeMessages, { prefixEndIndex: cachePrefixEndIndex })
    : safeMessages;
  const body = {
    model,
    messages: cachedMessages,
    temperature: 0.1, // Ajustado para ser más determinista en código
    stream: wantStream,
    ...(wantStream ? { stream_options: { include_usage: true } } : {}),
    ...(Number(maxTokens) > 0 ? { max_tokens: Math.floor(Number(maxTokens)) } : {}),
  };
  if (tools && tools.length) {
    body.tools = tools;
    body.tool_choice = toolChoice || "auto";
  }

  const idle = createIdleTimeout(Number(timeoutMs) || 0, Number(timeoutMs) > 0 ? Math.max(Number(timeoutMs), PROVIDER_MAX_TOTAL_MS) : 0);
  const requestSignal = mergeAbortSignals(signal, idle.signal);
  try {
    return await sendChatRequest({ url, body, apiKey, wantStream, signal, requestSignal, onTextDelta, onActivity: idle.touch });
  } catch (error) {
    // [FASE 3 · PUNTO 2] Aviso de turno fallido al sumidero que
    // inyecta main (el reporte opt-in). El viraje del usuario
    // (AGENT_STEER) NO es un fallo: es una orden suya. Avisar
    // jamás tumba el turno: el error original se relanza igual.
    if (error?.code !== "AGENT_STEER") {
      try {
        turnoFallidoSink?.(String(error?.code || (error?.status ? `http_${error.status}` : "") || error?.name || "Error"));
      } catch { /* reportar nunca tumba el turno */ }
    }
    throw error;
  } finally {
    idle.clear();
  }
}

// [FASE 3 · PUNTO 1] Medición de primer token: main inyecta el
// sumidero (el módulo de métricas de campo) con
// setPrimerTokenSink; sin sumidero no se mide nada y este
// archivo no gana dependencias nuevas. Medir jamás tumba un
// turno: todo el aviso va envuelto y se traga cualquier error.
let primerTokenSink = null;
function setPrimerTokenSink(fn) {
  primerTokenSink = typeof fn === "function" ? fn : null;
}

// [FASE 3 · PUNTO 2] Sumidero de turno fallido: main lo inyecta
// con setTurnoFallidoSink (el reporte opt-in de errores); sin
// sumidero no se reporta nada y este archivo no gana
// dependencias nuevas. Recibe solo un código corto del fallo.
let turnoFallidoSink = null;
function setTurnoFallidoSink(fn) {
  turnoFallidoSink = typeof fn === "function" ? fn : null;
}
function etiquetaPerfilPrimerToken(url, body) {
  let host = "";
  try { host = new URL(String(url || "")).hostname; } catch { /* sin host */ }
  return `${String(body?.model || "?")}@${host || "?"}`;
}

async function sendChatRequest({ url, body, apiKey, wantStream, signal, requestSignal, onTextDelta, onActivity }) {
  // t0 del envío: el primer token se mide desde que la petición
  // sale hasta que llega el primer delta real del stream (o la
  // respuesta completa, si el proveedor no hace streaming).
  const t0PrimerToken = Date.now();
  let primerTokenAvisado = false;
  const onFirstChunk = () => {
    if (primerTokenAvisado) return;
    primerTokenAvisado = true;
    try {
      primerTokenSink?.(etiquetaPerfilPrimerToken(url, body), Math.max(0, Date.now() - t0PrimerToken));
    } catch { /* medir nunca tumba el turno */ }
  };
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "x-api-key": apiKey || "",
        "anthropic-beta": "prompt-caching-2024-07-31",
      },
      body: JSON.stringify(body),
      signal: requestSignal,
    });
  } catch (error) {
    const abortReason = requestSignal?.reason || signal?.reason || error?.cause || error;
    if (abortReason?.code === "AGENT_STEER" || error?.code === "AGENT_STEER") {
      throw Object.assign(
        new Error(String(abortReason?.message || error?.message || "Nueva instruccion del usuario.")),
        { code: "AGENT_STEER" },
      );
    }
    if (error?.name === "TimeoutError" || /timeout|aborted|abort/i.test(String(error?.message || ""))) {
      throw createGatewayTimeoutError(524, error?.message || "");
    }
    throw error;
  }

  const contentType = String(res.headers?.get?.("content-type") || "").toLowerCase();
  try {
    if (!res.ok) {
      await parseProviderJsonOrThrow(res);
    }
    if (wantStream && contentType.includes("text/event-stream")) {
      const streamed = await readOpenAiStream(res, onTextDelta, requestSignal, onActivity, onFirstChunk);
      const msg = {
        content: streamed?.text || "",
        tool_calls: streamed?.toolCalls || [],
      };
      if (!String(msg.content).trim() && !msg.tool_calls.length) {
        throw Object.assign(new Error("El proveedor cortó la respuesta sin enviar contenido."), { code: "EMPTY_PROVIDER_RESPONSE", status: 502 });
      }
      return {
        text: msg.content || "",
        toolCalls: Array.isArray(msg.tool_calls) ? msg.tool_calls : [],
        usage: streamed?.usage ? normalizeUsage(streamed.usage) : null,
        // [EDITCORE-INTEGRAL-B6] Parcial declarado + contenido interno
        // procesado (aunque no haya callback del kernel): el llamador
        // decide con hechos, no con un EOF limpio disfrazado.
        partial: streamed?.partial === true,
        finishReason: streamed?.finishReason || null,
        sawContent: streamed?.sawContent === true || Boolean(msg.content) || msg.tool_calls.length > 0,
        ...(streamed?.streamError ? { streamError: streamed.streamError } : {}),
      };
    }
    if (contentType.includes("text/html")) {
      const html = await res.text().catch(() => "");
      throw createGatewayTimeoutError(res.status || 524, html.slice(0, 200));
    }
    const data = await parseProviderJsonOrThrow(res);
    // Sin streaming: el primer token ES la respuesta completa.
    onFirstChunk();
    const msg = data.choices?.[0]?.message || {};
    let toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if (!toolCalls.length && Array.isArray(msg.toolCalls)) toolCalls = msg.toolCalls;
    if (!toolCalls.length && msg.function_call) {
      toolCalls = [{
        id: `fn_${Date.now()}`,
        type: "function",
        function: {
          name: msg.function_call.name,
          arguments: msg.function_call.arguments || "{}",
        },
      }];
    }
    if (!String(msg.content || "").trim() && !toolCalls.length) {
      throw Object.assign(new Error("El proveedor devolvió una respuesta vacía."), { code: "EMPTY_PROVIDER_RESPONSE", status: 502 });
    }
    if (onTextDelta && msg.content) {
      try { onTextDelta(String(msg.content)); } catch { /* ignore */ }
    }
    return {
      text: msg.content || "",
      toolCalls,
      usage: data?.usage ? normalizeUsage(data.usage) : null,
      finishReason: data?.choices?.[0]?.finish_reason || null,
    };
  } catch (error) {
    if (error?.code === "PROVIDER_GATEWAY_TIMEOUT" || Number(error?.status) === 524 || isGatewayHtmlBody(error?.message)) {
      throw createGatewayTimeoutError(error?.status || 524, error?.detail || error?.message || "");
    }
    if (/API 524|524:|gateway time-?out|cloudflare/i.test(String(error?.message || ""))) {
      const wrapped = createGatewayTimeoutError(524, error.message);
      throw wrapped;
    }
    throw error;
  }
}

async function callChat({
  apiBaseUrl,
  apiKey,
  model,
  messages,
  tools,
  signal,
  toolChoice,
  timeoutMs = DEFAULT_PROVIDER_TIMEOUT_MS,
  stream = true,
  onTextDelta = null,
  maxTokens = 0,
  fallbackProfiles = [],
  onFallback = null,
  // [v5.2.7 — corrección] Aviso de reintento: se invoca ANTES de
  // reintentar un intento fallido, para que la superficie lo diga
  // en voz alta. El reintento histórico era mudo: un corte del
  // gateway a los ~2 min + reintento se vivía como una espera
  // eterna sin explicación.
  onRetry = null,
  // [EDITCORE-INTEGRAL-B6] Sesión viva: proveedor de token fresco
  // inyectado por el puente/main (helpers.refreshAccessToken). Ante
  // NO_SESSION se re-pide UNA vez y el paso se reintenta con el token
  // fresco antes de matar el turno.
  refreshApiKey = null,
  onSessionRefreshed = null,
  // [MEDIDOR ADMIN, 2026-12-03] Reporte de uso por llamada: se
  // invoca tras cada intento exitoso con el perfil que sirvio y
  // el uso normalizado. Main lo conecta SOLO para medir el uso
  // directo de ME AI del administrador; medir nunca tumba el
  // turno (el llamador y este punto tragan cualquier error).
  onUsageReport = null,
  // [EDITCORE-V500-A4] Frontera del prefijo (ver callChatSingleAttempt).
  cachePrefixEndIndex = -1,
}) {
  const profileList = orderProfiles([
    { apiBaseUrl, apiKey, model },
    ...(Array.isArray(fallbackProfiles) ? fallbackProfiles.map((p) => ({
      apiBaseUrl: p.baseUrl || p.apiBaseUrl,
      apiKey: p.apiKey,
      model: p.model || model,
    })) : []),
  ].filter((p) => p.apiBaseUrl && (p.apiKey || /127\.0\.0\.1|localhost/.test(p.apiBaseUrl)) && p.model), Date.now(), { vision: messagesHaveImages(messages) });

  let lastError = null;
  const failures = [];
  // [EDITCORE-INTEGRAL-B6] Un solo refresco de sesión por llamada.
  let sessionRefreshed = false;

  for (let pIdx = 0; pIdx < profileList.length; pIdx++) {
    const currentProfile = profileList[pIdx];
    const maxRetries = 2;

    if (pIdx > 0) {
      try {
        onFallback?.({
          index: pIdx,
          model: currentProfile.model,
          baseUrl: currentProfile.apiBaseUrl,
        });
      } catch { /* ignore */ }
    }

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      if (signal?.aborted) {
        const abortReason = signal?.reason;
        if (abortReason?.code === "AGENT_STEER") {
          throw Object.assign(new Error("Nueva instruccion del usuario."), { code: "AGENT_STEER" });
        }
        throw (abortReason || new Error("Operacion cancelada"));
      }

      // [EDITCORE-INTEGRAL-B6] streamedAny INTERNO: el provider cuenta
      // el contenido procesado AUNQUE el kernel no pase onTextDelta
      // (la ruta del kernel no lo pasa a propósito). Antes la guarda
      // «si ya salió texto, no reintentar» estaba muerta en esa ruta y
      // un fallo tras emitir contenido re-mandaba el prompt entero
      // cobrando dos veces. Ahora el conteo es propio: callback
      // interno siempre + banderas del lector de stream.
      let streamedAny = false;
      const countingDelta = (d, meta) => {
        if (d && !(meta && meta.reasoning)) streamedAny = true;
        if (onTextDelta) return onTextDelta(d, meta);
        return undefined;
      };
      try {
        const result = await callChatSingleAttempt({
          apiBaseUrl: currentProfile.apiBaseUrl,
          apiKey: currentProfile.apiKey,
          model: currentProfile.model,
          messages,
          tools,
          signal,
          toolChoice,
          timeoutMs,
          stream,
          onTextDelta: countingDelta,
          maxTokens,
          cachePrefixEndIndex,
        });
        if (result?.sawContent) streamedAny = true;
        if (typeof onUsageReport === "function" && result?.usage) {
          try {
            onUsageReport({
              baseUrl: currentProfile.apiBaseUrl,
              model: currentProfile.model,
              usage: result.usage,
            });
          } catch { /* medir nunca tumba el turno */ }
        }
        return result;
      } catch (err) {
        lastError = err;
        if (err?.code === "AGENT_STEER" || signal?.aborted) {
          throw err;
        }
        if (streamedAny || err?.sawContent === true) throw err;
        // [EDITCORE-INTEGRAL-B6] NO_SESSION: re-pedir token UNA vez y
        // reintentar ESTE paso con el token fresco (solo perfil
        // principal: es la ruta cloud de sesión). Si el refresco
        // falla, no hay costura o el NO_SESSION persiste tras el
        // refresco, el error final es de SESIÓN, jamás «API key».
        if (isNoSessionError(err) && pIdx === 0) {
          if (!sessionRefreshed && typeof refreshApiKey === "function") {
            sessionRefreshed = true;
            let fresh = null;
            try { fresh = await refreshApiKey(); } catch { fresh = null; }
            if (fresh && String(fresh) !== String(currentProfile.apiKey)) {
              currentProfile.apiKey = String(fresh);
              try { onSessionRefreshed?.(String(fresh)); } catch { /* ignore */ }
              attempt -= 1; // el reintento con token fresco no consume el presupuesto transitorio
              continue;
            }
          }
          throw Object.assign(new Error(SESSION_EXPIRED_MESSAGE), { status: 401, code: "NO_SESSION", providerCode: "NO_SESSION" });
        }
        let host = "";
        try { host = new URL(currentProfile.apiBaseUrl).host; } catch { /* sin host */ }
        logProviderError({
          model: currentProfile.model,
          host,
          profile: pIdx,
          attempt,
          status: Number(err?.status || 0) || null,
          code: err?.code || null,
          message: String(err?.providerRaw || err?.message || err).slice(0, 500),
        });
        const retry = !isRejectedKeyError(err) && isTransientError(err) && attempt < maxRetries - 1;
        if (!retry) failures.push({ host, status: Number(err?.status || 0) });
        if (isRejectedKeyError(err)) {
          rejectedKeys.set(currentProfile.apiKey, Date.now() + REJECTED_KEY_TTL_MS);
          break;
        }
        if (retry) {
          try { onRetry?.({ attempt, status: Number(err?.status || 0) || null, code: err?.code || null }); } catch { /* ignore */ }
          // [EDITCORE-INTEGRAL-B6] Retry-After manda cuando el
          // upstream lo envía (parseado en ai-core desde la cabecera,
          // con tope de 30 s de la taxonomía); sin cabecera, el
          // backoff histórico de 800 ms por intento.
          const waitMs = Number(err?.retryAfterMs) > 0 ? Number(err.retryAfterMs) : 800 * (attempt + 1);
          await delay(waitMs, signal).catch(() => {});
          continue;
        }
        break;
      }
    }
  }

  if (profileList.length > 1 && failures.length) throw allProvidersFailedError(failures, lastError);
  throw lastError || createGatewayTimeoutError(524, "No se pudo obtener respuesta del proveedor.");
}

module.exports = {
  callChat,
  callChatSingleAttempt,
  // [FASE 3 · PUNTO 1] Sumidero de primer token (lo inyecta main).
  setPrimerTokenSink,
  // [FASE 3 · PUNTO 2] Sumidero de turno fallido (lo inyecta main).
  setTurnoFallidoSink,
  orderProfiles,
  rejectedKeys,
  normalizeUsage,
  withCacheControl,
  GATEWAY_TIMEOUT_USER_MESSAGE,
  DEFAULT_PROVIDER_TIMEOUT_MS,
  // [EDITCORE-INTEGRAL-B6] Clasificación compartida, expuesta a tests.
  isTransientError,
  isNoSessionError,
};