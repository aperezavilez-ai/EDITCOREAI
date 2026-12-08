// ai-proxy: las consultas de IA de los usuarios de EditCoreAI pasan por aquí.
// Usa la clave del administrador (secreto del servidor, nunca llega a la app), mide los tokens reales
// de cada respuesta y cobra al usuario el costo real (dólares de panel × panel_usd_rate) multiplicado por el margen configurado.
// Rutas (compatibles con OpenAI): GET /ai-proxy/v1/models · POST /ai-proxy/v1/chat/completions
// Solo administrador: GET /ai-proxy/v1/admin/meai-balance (saldo global de ME AI)
// Solo administrador: POST /ai-proxy/v1/admin/record-usage (medir su uso DIRECTO de escritorio: la app reporta modelo y tokens de cada llamada que hizo sin pasar por este proxy, y aqui se registra con el mismo pricing y el mismo cobro — que para el admin es 0 — para que su consumo interno quede por llamada en el control, no como una resta ciega)

import {
  affordableOutputTokens,
  allowedModelNames,
  estimatePromptTokens,
  indexPricing,
  isModelAllowed,
  LOW_BALANCE_OUTPUT_CAP,
  maxCostUsd,
  MIN_OUTPUT_TOKENS,
  normalizeModelName,
  panelPricesPerMillion,
  providerCostUsd,
  readUsage,
  requestedOutputTokens,
  restrictToModels,
  sanitizeProviderText,
  scrubProviderFields,
  SseScrubber,
  StreamUsageTracker,
  usageOrEstimate,
} from "./pricing.mjs";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const UPSTREAM_BASE = (Deno.env.get("MEAI_BASE_URL") || "https://api.meai.cloud/v1").replace(/\/+$/, "");
const UPSTREAM_KEY = Deno.env.get("MEAI_API_KEY") || "";
const PRICING_URL = Deno.env.get("MEAI_PRICING_URL") || "https://api.meai.cloud/api/pricing";
const PRICING_GROUP = Deno.env.get("MEAI_GROUP") || "default";
const PRICING_TTL_MS = 60 * 60 * 1000;
const MAX_CONCURRENT_PER_USER = 4;

const MESSAGES: Record<string, string> = {
  NO_SESSION: "Inicia sesión en EditCoreAI para usar la IA.",
  ACCOUNT_SUSPENDED: "Tu cuenta está suspendida. Contacta al administrador.",
  OUT_OF_CREDITS: "Tu saldo se agotó. Recarga para seguir usando la IA de EditCoreAI.",
  MODEL_NOT_AVAILABLE: "Ese modelo no está disponible.",
  TOO_MANY_REQUESTS: "Tienes demasiadas consultas al mismo tiempo. Espera a que terminen.",
  NOT_CONFIGURED: "El servicio de IA no está configurado todavía.",
  UPSTREAM: "El servicio de IA no respondió. Intenta de nuevo.",
  BAD_REQUEST: "Solicitud inválida.",
};

let pricingCache: { at: number; value: ReturnType<typeof indexPricing> } | null = null;
const inFlight = new Map<string, number>();

function errorResponse(status: number, code: string, message = MESSAGES[code] || MESSAGES.UPSTREAM) {
  return new Response(JSON.stringify({ error: { code, message, type: "editcoreai_error" } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function keyModelIds(): Promise<string[]> {
  try {
    const res = await fetch(`${UPSTREAM_BASE}/models`, {
      headers: { Authorization: `Bearer ${UPSTREAM_KEY}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.data) ? data.data.map((m: { id?: string }) => String(m?.id || "")) : [];
  } catch {
    return [];
  }
}

// Cloudflare reemplaza las respuestas 502 por su propia página: los fallos del proveedor salen como 503.
function upstreamStatus(status: number) {
  return status >= 500 || [401, 402, 403].includes(status) ? 503 : status;
}

async function loadPricing() {
  if (pricingCache && Date.now() - pricingCache.at < PRICING_TTL_MS) return pricingCache.value;
  try {
    const res = await fetch(PRICING_URL, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(String(res.status));
    const value = restrictToModels(indexPricing(await res.json(), PRICING_GROUP), await keyModelIds());
    if (!value.models.size) throw new Error("sin modelos");
    pricingCache = { at: Date.now(), value };
  } catch (error) {
    if (!pricingCache) throw error;
  }
  return pricingCache.value;
}

async function userIdFromToken(token: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return typeof user?.id === "string" ? user.id : null;
}

async function serviceRpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${fn}: ${res.status}`);
  return await res.json();
}

function acquire(uid: string) {
  const current = inFlight.get(uid) || 0;
  if (current >= MAX_CONCURRENT_PER_USER) return false;
  inFlight.set(uid, current + 1);
  return true;
}

function release(uid: string) {
  const next = (inFlight.get(uid) || 1) - 1;
  if (next <= 0) inFlight.delete(uid);
  else inFlight.set(uid, next);
}

function keepAlive(promise: Promise<unknown>) {
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(promise);
}

async function releaseHold(hold: string | null) {
  if (!hold) return;
  try {
    await serviceRpc("editcoreai_proxy_release", { p_reservation: hold });
  } catch (error) {
    console.error("reserva sin liberar", String(error));
  }
}

// Reserva en la base el costo máximo de la respuesta antes de llamar al proveedor: con consultas en paralelo
// o saldo bajo, nadie consume más de lo que tiene. Si no alcanza para el tope, se acorta la respuesta.
async function reserveCredits(uid: string, price: unknown, groupRatio: number, body: Record<string, unknown>) {
  const promptTokens = estimatePromptTokens(body);
  const requested = requestedOutputTokens(body);
  const first = await serviceRpc("editcoreai_proxy_reserve", {
    p_user: uid,
    p_provider_cost: maxCostUsd(price as never, groupRatio, promptTokens, requested),
  });
  if (first?.ok) return { ok: true, hold: first.reservation || null, outputCap: null as number | null };
  const affordable = affordableOutputTokens(price as never, groupRatio, promptTokens, Number(first?.available_panel) || 0);
  const outputCap = Math.min(requested, LOW_BALANCE_OUTPUT_CAP, affordable);
  if (outputCap < MIN_OUTPUT_TOKENS) return { ok: false, hold: null, outputCap: null };
  const second = await serviceRpc("editcoreai_proxy_reserve", {
    p_user: uid,
    p_provider_cost: maxCostUsd(price as never, groupRatio, promptTokens, outputCap),
  });
  if (!second?.ok) return { ok: false, hold: null, outputCap: null };
  return { ok: true, hold: second.reservation || null, outputCap };
}

async function chargeUsage(uid: string, model: string, price: unknown, groupRatio: number, usage: Record<string, unknown>, hold: string | null = null) {
  const u = readUsage(usage);
  const cost = providerCostUsd(price as never, usage, groupRatio);
  try {
    await serviceRpc("editcoreai_proxy_charge", {
      p_user: uid,
      p_model: model,
      p_tokens_in: u.promptTokens,
      p_tokens_out: u.completionTokens,
      p_cached_tokens: u.cachedTokens,
      p_provider_cost: cost,
      p_reservation: hold,
    });
  } catch (error) {
    console.error("cobro fallido", model, cost, String(error));
  }
  maybeRecordSnapshot();
}

// Saldo global de ME AI en dólares de panel: límite (hard_limit_usd) menos lo gastado (total_usage viene en centavos).
async function readMeaiBalance() {
  const get = async (path: string) => {
    const res = await fetch(`${UPSTREAM_BASE}${path}`, {
      headers: { Authorization: `Bearer ${UPSTREAM_KEY}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return await res.json();
  };
  const [sub, usage] = await Promise.all([get("/dashboard/billing/subscription"), get("/dashboard/billing/usage")]);
  const limit = Number(sub?.hard_limit_usd ?? sub?.system_hard_limit_usd);
  const used = Number(usage?.total_usage) / 100;
  if (!Number.isFinite(limit) || !Number.isFinite(used)) throw new Error("respuesta de saldo inválida");
  return { limit: Math.round(limit * 10000) / 10000, used: Math.round(used * 10000) / 10000 };
}

let lastSnapshotAt = 0;
const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;

async function recordMeaiSnapshot() {
  const balance = await readMeaiBalance();
  lastSnapshotAt = Date.now();
  await serviceRpc("editcoreai_proxy_meai_snapshot", { p_limit: balance.limit, p_used: balance.used });
  return balance;
}

function maybeRecordSnapshot() {
  if (Date.now() - lastSnapshotAt < SNAPSHOT_EVERY_MS) return;
  lastSnapshotAt = Date.now();
  keepAlive(recordMeaiSnapshot().catch((error) => console.error("medidor ME AI", String(error))));
}

async function handleMeaiBalance() {
  const [balance, prices] = await Promise.all([
    recordMeaiSnapshot(),
    loadPricing().then(panelPricesPerMillion).catch(() => []),
  ]);
  return new Response(JSON.stringify({
    ok: true,
    limit_panel: balance.limit,
    used_panel: balance.used,
    remaining_panel: Math.max(balance.limit - balance.used, 0),
    taken_at: new Date().toISOString(),
    prices,
  }), { headers: { "content-type": "application/json" } });
}

async function handleRecordUsage(req: Request, uid: string) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "BAD_REQUEST");
  }
  const model = normalizeModelName(body.model);
  const pricing = await loadPricing();
  const price = pricing.models.get(model);
  if (!price) return errorResponse(400, "MODEL_NOT_AVAILABLE");
  const usage = {
    prompt_tokens: Math.max(0, Number(body.tokens_in) || 0),
    completion_tokens: Math.max(0, Number(body.tokens_out) || 0),
    prompt_tokens_details: { cached_tokens: Math.max(0, Number(body.cached_tokens) || 0) },
  };
  if (!usage.prompt_tokens && !usage.completion_tokens) return errorResponse(400, "BAD_REQUEST");
  await chargeUsage(uid, model, price, pricing.groupRatio, usage);
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
}

async function handleModels(account: Record<string, unknown>) {
  const pricing = await loadPricing();
  const names = allowedModelNames(pricing, account.allowed_models as string[] | null);
  return new Response(JSON.stringify({
    object: "list",
    data: names.map((id) => ({ id, object: "model", owned_by: "editcoreai" })),
  }), { headers: { "content-type": "application/json" } });
}

async function handleChat(req: Request, uid: string, account: Record<string, unknown>) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "BAD_REQUEST");
  }
  const model = normalizeModelName(body.model);
  const pricing = await loadPricing();
  const price = pricing.models.get(model);
  if (!price || !isModelAllowed(pricing, account.allowed_models as string[] | null, model)) {
    return errorResponse(400, "MODEL_NOT_AVAILABLE");
  }

  if (!acquire(uid)) return errorResponse(429, "TOO_MANY_REQUESTS");
  const unlimited = account.is_unlimited === true || account.role === "admin";
  let hold: string | null = null;
  let outputCap: number | null = null;
  if (!unlimited) {
    let reserved;
    try {
      reserved = await reserveCredits(uid, price, pricing.groupRatio, body);
    } catch {
      release(uid);
      return errorResponse(503, "UPSTREAM", "El servidor de cuentas no respondió.");
    }
    if (!reserved.ok) {
      release(uid);
      return errorResponse(402, "OUT_OF_CREDITS");
    }
    hold = reserved.hold;
    outputCap = reserved.outputCap;
  }
  const wantStream = body.stream === true;
  const upstreamBody = {
    ...body,
    model,
    ...(outputCap ? (body.max_completion_tokens != null ? { max_completion_tokens: outputCap } : { max_tokens: outputCap }) : {}),
    ...(wantStream ? { stream_options: { include_usage: true } } : {}),
  };
  const promptText = JSON.stringify(body.messages || "");

  let upstream: Response;
  try {
    upstream = await fetch(`${UPSTREAM_BASE}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${UPSTREAM_KEY}` },
      body: JSON.stringify(upstreamBody),
      signal: req.signal,
    });
  } catch {
    await releaseHold(hold);
    release(uid);
    return errorResponse(503, "UPSTREAM");
  }

  if (!upstream.ok) {
    await releaseHold(hold);
    release(uid);
    const raw = await upstream.text().catch(() => "");
    let detail = "";
    try { detail = String(JSON.parse(raw)?.error?.message || ""); } catch { detail = raw; }
    if (/no access to model|model_not_found|model not found/i.test(detail)) return errorResponse(400, "MODEL_NOT_AVAILABLE");
    // 401/402/403 del proveedor son problemas de la cuenta del administrador, no del usuario.
    return errorResponse(upstreamStatus(upstream.status), "UPSTREAM", detail ? sanitizeProviderText(detail) : MESSAGES.UPSTREAM);
  }

  if (!wantStream) {
    const data = await upstream.json().catch(() => null);
    const outputChars = JSON.stringify(data?.choices || "").length;
    await chargeUsage(uid, model, price, pricing.groupRatio, usageOrEstimate(data?.usage, promptText, outputChars), hold);
    release(uid);
    return new Response(JSON.stringify(scrubProviderFields(data, model)), { headers: { "content-type": "application/json" } });
  }

  const tracker = new StreamUsageTracker();
  const scrubber = new SseScrubber(model);
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let settled = false;
  const settle = async () => {
    if (settled) return;
    settled = true;
    tracker.finish();
    await chargeUsage(uid, model, price, pricing.groupRatio, usageOrEstimate(tracker.usage, promptText, tracker.outputChars), hold);
    release(uid);
  };
  // [EDITCORE-INTEGRAL-B6] Parcial NUNCA completo: si el upstream
  // corta a mitad de stream, el cliente recibía un EOF limpio sin
  // [DONE] ni marco de error y presentaba la respuesta parcial como
  // completa (y un tool_call cortado se ejecutaba con args {}). Ahora
  // la lectura va envuelta: ante un error de transporte del upstream
  // se emite un marco SSE de error EXPLÍCITO en el formato que el
  // cliente ya parsea (un evento `data:` con campo `error`, que
  // runtime/ai-core.js#readOpenAiStream traduce a partial:true):
  //   data: {"error":{"code":"UPSTREAM_STREAM_CUT","message":"…","partial":true}}
  // seguido de [DONE] para cerrar el stream de forma ordenada.
  // (Un pipeTo con .catch(() => {}) no basta: al errorarse el
  // writable, el flush del transform no garantiza ejecutarse.)
  const upstreamReader = upstream.body!.getReader();
  const cutFrame = `data: ${JSON.stringify({ error: { code: "UPSTREAM_STREAM_CUT", message: "El proveedor cortó la respuesta a mitad de la transmisión: la respuesta es parcial.", partial: true, type: "editcoreai_error" } })}\n\ndata: [DONE]\n\n`;
  const guarded = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await upstreamReader.read();
        if (done) {
          const rest = scrubber.finish();
          if (rest) controller.enqueue(encoder.encode(rest));
          controller.close();
          void settle();
          return;
        }
        const text = decoder.decode(value, { stream: true });
        tracker.push(text);
        const clean = scrubber.push(text);
        if (clean) controller.enqueue(encoder.encode(clean));
      } catch {
        try {
          const rest = scrubber.finish();
          if (rest) controller.enqueue(encoder.encode(rest));
        } catch { /* el resto ya no es recuperable */ }
        controller.enqueue(encoder.encode(cutFrame));
        controller.close();
        void settle();
      }
    },
    cancel() {
      try { upstreamReader.cancel(); } catch { /* ignore */ }
      void settle();
    },
  });
  return new Response(guarded, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  const isModels = req.method === "GET" && path.endsWith("/v1/models");
  const isChat = req.method === "POST" && path.endsWith("/v1/chat/completions");
  const isMeaiBalance = req.method === "GET" && path.endsWith("/v1/admin/meai-balance");
  const isRecordUsage = req.method === "POST" && path.endsWith("/v1/admin/record-usage");
  if (!isModels && !isChat && !isMeaiBalance && !isRecordUsage) return errorResponse(404, "BAD_REQUEST", "Ruta no encontrada.");
  if (!UPSTREAM_KEY || !SERVICE_KEY || !SUPABASE_URL) return errorResponse(503, "NOT_CONFIGURED");

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const uid = token ? await userIdFromToken(token) : null;
  if (!uid) return errorResponse(401, "NO_SESSION");

  let account: Record<string, unknown>;
  try {
    account = await serviceRpc("editcoreai_proxy_account", { p_user: uid });
  } catch {
    return errorResponse(503, "UPSTREAM", "El servidor de cuentas no respondió.");
  }
  if (account.status !== "active") return errorResponse(403, "ACCOUNT_SUSPENDED");
  const unlimited = account.is_unlimited === true || account.role === "admin";
  if (isChat && !unlimited && !(Number(account.credits_balance) > 0)) return errorResponse(402, "OUT_OF_CREDITS");
  if (isMeaiBalance && account.role !== "admin") return errorResponse(403, "BAD_REQUEST", "Solo el administrador puede ver el saldo de ME AI.");
  if (isRecordUsage && account.role !== "admin") return errorResponse(403, "BAD_REQUEST", "Solo el administrador registra su uso directo.");

  try {
    if (isMeaiBalance) return await handleMeaiBalance();
    if (isRecordUsage) return await handleRecordUsage(req, uid);
    return isModels ? await handleModels(account) : await handleChat(req, uid, account);
  } catch (error) {
    console.error("ai-proxy", String(error));
    return errorResponse(502, "UPSTREAM");
  }
});
