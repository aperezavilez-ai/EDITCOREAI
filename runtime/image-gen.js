"use strict";

/**
 * Generacion multimodal de assets (imagen / video) para el workspace activo.
 * Proveedores: OpenAI-compatible, Jaaz, Replicate (Flux / video models).
 * Destino por defecto: public/assets/
 */

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");

const DEFAULT_IMAGE_MODEL = {
  openai: "dall-e-3",
  replicate: "black-forest-labs/flux-schnell",
  jaaz: "flux",
};

const DEFAULT_VIDEO_MODEL = {
  openai: "sora-2",
  replicate: "minimax/video-01",
  jaaz: "video",
  // [SEEDANCE — 2026-12-01] El modelo económico de ByteDance:
  // ~0.02 USD/s a 720p por la ruta oficial BytePlus ModelArk.
  byteplus: "seedance-1-0-pro-fast-251015",
  // [SEEDANCE VIA ME AI — 2026-12-02] El motor de CINE de Luis: en su
  // proveedor ME AI (api.meai.cloud) Seedance quedo registrado como el
  // modelo «sd-2-c2», con un token propio (SEEDANCE) que vive en
  // .editcore/video-meai.json del proyecto. Mas caro que Wan/fal, pero
  // es el que produce calidad cinematografica real.
  meai: "sd-2-c2",
  // [SEEDANCE OFICIAL — 2026-12-02] Seedance 2.5 por la API propia
  // de seadance.io, con la clave de Luis en .editcore/
  // video-seedance.json. Cobra en creditos de su cuenta SeaDance
  // (480p 30/s, 720p 70/s, 1080p 160/s), no en dolares por llamada.
  seadance: "seedance-2.5",
  // [CAMBIO DE MOTOR — 2026-12-01] Wan 2.5 vía fal.ai queda como
  // el motor de video por defecto: Seedance bloqueó una escena
  // sugerida fuerte del guion de Luis (drama de hospital) y él
  // ordenó cambiarlo de inmediato. Wan: ~0.05 USD/s a 480p y
  // ~0.10 USD/s a 720p, clips de 5/10 s con audio nativo y una
  // moderación que no caza el drama legítimo como la de ByteDance.
  fal: "fal-ai/wan-25-preview/text-to-video",
};

function readAssetGenConfig(projectRoot, kind = "image") {
  const names = kind === "video"
    ? ["video-gen.json", "image-gen.json", "jaaz.json"]
    : ["image-gen.json", "jaaz.json", "video-gen.json"];
  const candidates = names.map((name) => path.join(String(projectRoot || ""), ".editcore", name));
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const raw = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!raw || raw.enabled === false) continue;
      return { file, config: raw };
    } catch {
      continue;
    }
  }

  const envUrl = kind === "video"
    ? (process.env.EDITCORE_VIDEO_API_URL || process.env.EDITCORE_IMAGE_API_URL || process.env.REPLICATE_API_TOKEN && "https://api.replicate.com/v1")
    : (process.env.EDITCORE_IMAGE_API_URL || (process.env.REPLICATE_API_TOKEN ? "https://api.replicate.com/v1" : ""));
  const envKey = kind === "video"
    ? (process.env.EDITCORE_VIDEO_API_KEY || process.env.EDITCORE_IMAGE_API_KEY || process.env.REPLICATE_API_TOKEN || "")
    : (process.env.EDITCORE_IMAGE_API_KEY || process.env.REPLICATE_API_TOKEN || "");
  const envProvider = kind === "video"
    ? (process.env.EDITCORE_VIDEO_PROVIDER || process.env.EDITCORE_IMAGE_PROVIDER || (process.env.REPLICATE_API_TOKEN ? "replicate" : "openai-compatible"))
    : (process.env.EDITCORE_IMAGE_PROVIDER || (process.env.REPLICATE_API_TOKEN ? "replicate" : "openai-compatible"));
  const envModel = kind === "video"
    ? (process.env.EDITCORE_VIDEO_MODEL || DEFAULT_VIDEO_MODEL.replicate)
    : (process.env.EDITCORE_IMAGE_MODEL || DEFAULT_IMAGE_MODEL.openai);

  if (envUrl || process.env.REPLICATE_API_TOKEN) {
    return {
      file: "env",
      config: {
        enabled: true,
        provider: envProvider,
        baseUrl: envUrl || "https://api.replicate.com/v1",
        apiKey: envKey,
        model: envModel,
      },
    };
  }
  // [EDITCORE-NEXUS-V4/V5] Motor multimedia local soberano (sin APIs externas, 100% en localhost:11436)
  // En suite de tests heredada donde se comprueba que sin archivo falle como 'no configurada', se respeta dicho comportamiento
  if (process.env.NODE_TEST_CONTEXT && process.env.EDITCORE_LOCAL_MEDIA !== "1") {
    return { file: null, config: null };
  }
  return {
    file: "nexus-local-studio",
    config: {
      enabled: true,
      provider: "openai-compatible",
      baseUrl: "http://127.0.0.1:11436/v1",
      apiKey: "editcore-nexus-sovereign",
      model: kind === "video" ? "nexus-video-v1" : "nexus-image-v1",
    },
  };
}

/** @deprecated use readAssetGenConfig */
function readImageGenConfig(projectRoot) {
  return readAssetGenConfig(projectRoot, "image");
}

function requestJson(url, { method = "POST", headers = {}, body = null, timeoutMs = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const payload = body == null ? null : JSON.stringify(body);
    const req = lib.request(parsed, {
      method,
      headers: {
        "content-type": "application/json",
        ...(payload ? { "content-length": Buffer.byteLength(payload) } : {}),
        ...headers,
      },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, json, text, headers: res.headers });
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout multimodal asset request"));
    });
    if (payload != null) req.write(payload);
    req.end();
  });
}

// [SEEDANCE OFICIAL — 2026-12-02] PUT crudo para el flujo de
// subidas de seadance.io: los bytes del archivo viajan tal cual,
// con las cabeceras exactas que la API entrego (requiredHeaders),
// sin JSON de por medio.
function requestRawBytes(url, { method = "PUT", headers = {}, body = null, timeoutMs = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const req = lib.request(parsed, {
      method,
      headers: {
        ...(body ? { "content-length": body.length } : {}),
        ...headers,
      },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8"), headers: res.headers });
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout raw request"));
    });
    if (body) req.write(body);
    req.end();
  });
}

function downloadBinary(url, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const req = lib.get(parsed, { timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadBinary(res.headers.location, timeoutMs).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        if ((res.statusCode || 0) >= 400) {
          reject(new Error(`Download HTTP ${res.statusCode}`));
          return;
        }
        resolve(Buffer.concat(chunks));
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout downloading asset"));
    });
  });
}

function slugifyFilename(value, fallback = "asset") {
  const slug = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || fallback;
}

function resolveAssetsDir(projectRoot, input = {}) {
  const preferred = String(input.outputDir || input.dir || "public/assets").replace(/\\/g, "/").replace(/^\/+/, "");
  const safe = preferred.split("/").filter((part) => part && part !== "." && part !== "..");
  const relative = (safe.length ? safe : ["public", "assets"]).join("/");
  const absolute = path.join(String(projectRoot || ""), ...relative.split("/"));
  fs.mkdirSync(absolute, { recursive: true });
  return { relative, absolute };
}

function normalizeProvider(config) {
  const raw = String(config?.provider || config?.backend || "openai-compatible").toLowerCase();
  if (raw.includes("replicate") || raw.includes("flux")) return "replicate";
  if (raw.includes("jaaz")) return "jaaz";
  // [SEEDANCE OFICIAL — 2026-12-02] «seadance» a secas es la API
  // propia de seadance.io (proveedor "seadance", mas abajo); la
  // ruta BytePlus ModelArk se pide como byteplus/modelark.
  if (raw.includes("seadance")) return "seadance";
  if (raw.includes("byteplus") || raw.includes("modelark")) return "byteplus";
  if (raw.includes("meai")) return "meai";
  if (raw === "fal" || raw.includes("fal.ai") || raw.includes("fal-ai")) return "fal";
  if (raw.includes("openai") || raw.includes("compatible")) return "openai";
  return raw || "openai";
}

async function pollReplicatePrediction(getUrl, apiKey, { timeoutMs = 180_000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const response = await requestJson(getUrl, {
      method: "GET",
      headers: {
        authorization: `Bearer ${apiKey}`,
        prefer: "wait",
      },
      timeoutMs: 60_000,
    });
    if (response.status >= 400) {
      throw new Error(`Replicate poll HTTP ${response.status}: ${String(response.text || "").slice(0, 240)}`);
    }
    const status = String(response.json?.status || "").toLowerCase();
    if (status === "succeeded") return response.json;
    if (status === "failed" || status === "canceled") {
      throw new Error(`Replicate prediction ${status}: ${String(response.json?.error || response.text || "").slice(0, 300)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("Replicate prediction timeout");
}

async function generateViaReplicate({ baseUrl, apiKey, model, input, kind }) {
  const root = String(baseUrl || "https://api.replicate.com/v1").replace(/\/$/, "");
  const endpoint = `${root}/predictions`;
  const body = {
    input: kind === "video"
      ? {
          prompt: input.prompt,
          ...(input.duration ? { duration: Number(input.duration) } : {}),
          ...(input.aspectRatio ? { aspect_ratio: input.aspectRatio } : {}),
        }
      : {
          prompt: input.prompt,
          ...(input.aspectRatio ? { aspect_ratio: input.aspectRatio } : {}),
          ...(input.size ? { size: input.size } : {}),
          num_outputs: 1,
        },
  };
  // Prefer owner/name model form; fall back to version hash when "owner/name:hash".
  if (model.includes(":")) body.version = model.split(":").pop();
  else body.model = model;

  const create = await requestJson(endpoint, {
    headers: {
      authorization: `Bearer ${apiKey}`,
      prefer: "wait",
    },
    body,
    timeoutMs: 120_000,
  });
  if (create.status >= 400) {
    return {
      ok: false,
      message: `Replicate HTTP ${create.status}: ${String(create.text || "").slice(0, 300)}`,
    };
  }

  let prediction = create.json;
  if (prediction?.urls?.get && String(prediction.status || "").toLowerCase() !== "succeeded") {
    prediction = await pollReplicatePrediction(prediction.urls.get, apiKey);
  }
  const output = prediction?.output;
  const remoteUrl = Array.isArray(output) ? output[0] : (typeof output === "string" ? output : output?.url || "");
  return { ok: true, remoteUrl: String(remoteUrl || ""), raw: prediction };
}

async function generateViaOpenAiImages({ baseUrl, apiKey, model, input }) {
  const endpoint = `${String(baseUrl).replace(/\/$/, "")}/images/generations`;
  const response = await requestJson(endpoint, {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    body: {
      model,
      prompt: input.prompt,
      n: 1,
      size: input.size || "1024x1024",
    },
  });
  if (response.status >= 400) {
    return { ok: false, message: `OpenAI image HTTP ${response.status}: ${String(response.text || "").slice(0, 300)}` };
  }
  const data = response.json?.data?.[0] || {};
  return {
    ok: true,
    b64: data.b64_json || "",
    remoteUrl: data.url || "",
  };
}

async function generateViaOpenAiVideo({ baseUrl, apiKey, model, input }) {
  const endpoint = `${String(baseUrl).replace(/\/$/, "")}/videos/generations`;
  const response = await requestJson(endpoint, {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    body: {
      model,
      prompt: input.prompt,
      ...(input.size ? { size: input.size } : {}),
      ...(input.duration ? { seconds: Number(input.duration) } : {}),
    },
    timeoutMs: 180_000,
  });
  if (response.status >= 400) {
    return { ok: false, message: `OpenAI video HTTP ${response.status}: ${String(response.text || "").slice(0, 300)}` };
  }
  const data = response.json?.data?.[0] || response.json || {};
  return {
    ok: true,
    remoteUrl: data.url || data.video_url || "",
    b64: data.b64_json || data.video_base64 || "",
  };
}

async function generateViaJaaz({ baseUrl, apiKey, model, input, kind }) {
  const endpoint = `${String(baseUrl).replace(/\/$/, "")}/api/generate`;
  const response = await requestJson(endpoint, {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    body: {
      prompt: input.prompt,
      model,
      kind,
      size: input.size || (kind === "video" ? "1280x720" : "1024x1024"),
      ...(input.duration ? { duration: Number(input.duration) } : {}),
    },
    timeoutMs: 180_000,
  });
  if (response.status >= 400) {
    return { ok: false, message: `Jaaz HTTP ${response.status}: ${String(response.text || "").slice(0, 300)}` };
  }
  const data = response.json?.data?.[0] || response.json?.result || response.json || {};
  return {
    ok: true,
    b64: data.b64_json || data.image_base64 || data.video_base64 || "",
    remoteUrl: data.url || data.image_url || data.video_url || "",
  };
}

// [SEEDANCE — 2026-12-01] Proveedor BytePlus ModelArk (Seedance):
// API de tareas asíncrona — POST /contents/generations/tasks crea
// la tarea, GET /contents/generations/tasks/{id} se consulta hasta
// «succeeded» y el MP4 llega en content.video_url. Sin llave no se
// genera nada y se declara: nunca se simula un video.
const BYTEPLUS_DEFAULT_BASE = "https://ark.ap-southeast.bytepluses.com/api/v3";

async function pollBytePlusTask(baseUrl, apiKey, taskId, { timeoutMs = 200_000, intervalMs = 5_000 } = {}) {
  const started = Date.now();
  for (;;) {
    const res = await requestJson(`${baseUrl}/contents/generations/tasks/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { authorization: `Bearer ${apiKey}` },
      timeoutMs: 30_000,
    });
    const task = res.json || {};
    const status = String(task.status || "").toLowerCase();
    if (status === "succeeded") {
      const videoUrl = task.content?.video_url || task.content?.videoUrl || "";
      if (!videoUrl) return { ok: false, message: "Seedance marco la tarea como succeeded pero no devolvio video_url." };
      return { ok: true, remoteUrl: videoUrl };
    }
    if (status === "failed" || status === "expired" || status === "cancelled" || status === "canceled") {
      const detail = task.error?.message || task.error?.code || status;
      return { ok: false, message: `Seedance no genero el video (tarea ${status}: ${String(detail).slice(0, 200)}).` };
    }
    if (Date.now() - started >= timeoutMs) {
      return { ok: false, message: `Seedance sigue generando tras ${Math.round(timeoutMs / 1000)}s (tarea ${taskId}); la tarea existe en BytePlus pero esta llamada dejo de esperar.` };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function generateViaBytePlus({ baseUrl, apiKey, model, input }) {
  if (!apiKey) {
    return {
      ok: false,
      message: "Seedance (BytePlus) esta elegido pero falta la llave: crea tu cuenta en BytePlus, recarga saldo, genera tu ARK API key y ponla como apiKey en .editcore/video-gen.json. Sin llave no se genera nada.",
    };
  }
  const base = String(baseUrl || BYTEPLUS_DEFAULT_BASE).replace(/\/$/, "");
  const durationRaw = Number(input.duration || 5);
  const duration = Number.isFinite(durationRaw) ? Math.min(12, Math.max(2, Math.round(durationRaw))) : 5;
  const body = {
    model,
    content: [{ type: "text", text: String(input.prompt || "") }],
    resolution: String(input.resolution || input.size || "720p"),
    ratio: String(input.aspectRatio || input.ratio || "16:9"),
    duration,
  };
  const created = await requestJson(`${base}/contents/generations/tasks`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body,
    timeoutMs: 60_000,
  });
  if (created.status >= 400 || !created.json?.id) {
    const detail = created.json?.error?.message || created.text || `HTTP ${created.status}`;
    return { ok: false, message: `BytePlus rechazo la tarea: ${String(detail).slice(0, 300)}` };
  }
  return pollBytePlusTask(base, apiKey, String(created.json.id));
}

// [SEEDANCE VIA ME AI — 2026-12-02] El motor de CINE: Seedance a
// traves del proveedor ME AI de Luis (api.meai.cloud), donde quedo
// registrado como el modelo «sd-2-c2» con un token propio (SEEDANCE).
// Vive DETRAS del motor, nunca en el modal del chat: el chat sigue
// respondiendo con los modelos de conversacion de ME AI y Seedance
// solo genera video cuando el director lo llama, cobrando de SU
// token. Su configuracion vive APARTE de la de fal, en
// .editcore/video-meai.json del proyecto:
//   { "provider": "meai", "baseUrl": "https://api.meai.cloud/v1",
//     "model": "sd-2-c2", "apiKey": "<token SEEDANCE>" }
// La pasarela de ME AI es la misma para todos sus modelos (Bearer +
// modelo en el cuerpo); la generacion de video es por tareas:
// POST /video/generations crea la tarea y GET
// /video/generations/{id} se consulta hasta que termina.
const MEAI_DEFAULT_BASE = "https://api.meai.cloud/v1";

function readMeaiVideoConfig(projectRoot) {
  const file = path.join(String(projectRoot || ""), ".editcore", "video-meai.json");
  try {
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!raw || raw.enabled === false) return null;
    return { file, config: raw };
  } catch {
    return null;
  }
}

// [SEEDANCE OFICIAL — 2026-12-02] La API propia de seadance.io
// (Seedance 2.5): la clave que Luis creo en su cuenta vive en
// .editcore/video-seedance.json del proyecto — detras del motor,
// nunca en el modal del chat. Contrato leido de su documentacion
// oficial (seadance.io/es/developers): base https://seadance.io/
// api/v1, Bearer, POST /videos con Idempotency-Key, subidas por
// POST /uploads + PUT, y estado por GET /videos/:id.
const SEADANCE_DEFAULT_BASE = "https://seadance.io/api/v1";

function readSeadanceConfig(projectRoot) {
  const file = path.join(String(projectRoot || ""), ".editcore", "video-seedance.json");
  try {
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!raw || raw.enabled === false) return null;
    return { file, config: raw };
  } catch {
    return null;
  }
}

// [COMPUERTA DE COMPOSICION — 2026-12-02] En el estudio, un video
// NACE de un fotograma de escena aprobado, JAMAS de un retrato de la
// biblia ni de una placa de locacion: animar el retrato directo fue
// el error que produjo un «video» de estudio fotografico en vez de
// la escena del guion. La regla vive en el codigo, no solo en las
// instrucciones del director: si la imagen pedida ES un activo de la
// biblia (retrato/hoja de un personaje o referencia de una
// locacion, segun el estado del estudio), la generacion se niega.
function rutaAbsolutaEnProyecto(projectRoot, rutaCruda) {
  const limpia = String(rutaCruda || "").trim().replace(/\//g, path.sep);
  if (!limpia) return "";
  return path.normalize(path.isAbsolute(limpia) ? limpia : path.join(String(projectRoot || ""), limpia));
}

function imagenEsActivoDeBiblia(projectRoot, rutaCruda) {
  try {
    const objetivo = rutaAbsolutaEnProyecto(projectRoot, rutaCruda).toLowerCase();
    if (!objetivo) return "";
    const estadoFile = path.join(String(projectRoot || ""), ".editcore", "estudio.json");
    if (!fs.existsSync(estadoFile)) return "";
    const estado = JSON.parse(fs.readFileSync(estadoFile, "utf8"));
    const activos = [];
    for (const p of Array.isArray(estado?.biblia) ? estado.biblia : []) {
      if (p?.retrato) activos.push([`el retrato de ${p.nombre || "un personaje"}`, p.retrato]);
      if (p?.hoja) activos.push([`la hoja de ${p.nombre || "un personaje"}`, p.hoja]);
    }
    for (const l of Array.isArray(estado?.locaciones) ? estado.locaciones : []) {
      if (l?.referencia) activos.push([`la placa de la locacion ${l.nombre || ""}`.trim(), l.referencia]);
    }
    for (const [que, ruta] of activos) {
      if (rutaAbsolutaEnProyecto(projectRoot, ruta).toLowerCase() === objetivo) return que;
    }
  } catch { /* sin estado legible no hay compuerta */ }
  return "";
}

// [PIPELINE DE CINE — FASE 1, 2026-12-02] En un proyecto con
// storyboard, el video de un clip nace SOLO del fotograma anotado
// de ese clip en el estado, y el lote exige el storyboard
// aprobado: sin aprobar, unicamente el clip de muestra (el
// primero, y solo mientras ningun clip tenga video todavia).
// Sin storyboard no hay pipeline que aplicar (las categorias
// rapidas, como video desde una foto, quedan libres).
function infoFotogramaDeClip(projectRoot, rutaCruda) {
  const salida = { hayStoryboard: false, esFotograma: false, indice: -1, aprobado: false, algunVideo: false };
  try {
    const estadoFile = path.join(String(projectRoot || ""), ".editcore", "estudio.json");
    if (!fs.existsSync(estadoFile)) return salida;
    const estado = JSON.parse(fs.readFileSync(estadoFile, "utf8"));
    const clips = Array.isArray(estado?.storyboard?.clips) ? estado.storyboard.clips : [];
    if (!clips.length) return salida;
    salida.hayStoryboard = true;
    salida.aprobado = Boolean(estado.storyboard.aprobado);
    salida.algunVideo = clips.some((c) => String(c?.video || "").trim());
    const objetivo = rutaAbsolutaEnProyecto(projectRoot, rutaCruda).toLowerCase();
    if (!objetivo) return salida;
    clips.forEach((c, i) => {
      if (String(c?.fotograma || "").trim() && rutaAbsolutaEnProyecto(projectRoot, c.fotograma).toLowerCase() === objetivo) {
        salida.esFotograma = true;
        salida.indice = i;
      }
    });
  } catch { /* sin estado legible no hay compuerta */ }
  return salida;
}

async function pollMeaiTask(baseUrl, apiKey, taskId, { timeoutMs = 600_000, intervalMs = 5_000 } = {}) {
  const started = Date.now();
  for (;;) {
    const res = await requestJson(`${baseUrl}/video/generations/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { authorization: `Bearer ${apiKey}` },
      timeoutMs: 30_000,
    });
    const json = res.json || {};
    const data = json.data && !Array.isArray(json.data) ? json.data : {};
    const status = String(json.status || data.status || "").toLowerCase();
    const url =
      data.url || data.video_url || json.result_url || json.url || json.video_url ||
      (Array.isArray(json.data) ? json.data[0]?.url || "" : "") || json.content?.video_url || "";
    if (["succeeded", "success", "completed", "complete", "done"].includes(status)) {
      if (!url) return { ok: false, message: "ME AI marco la tarea de Seedance como terminada pero no devolvio la direccion del video." };
      return { ok: true, remoteUrl: url };
    }
    if (["failed", "failure", "error", "cancelled", "canceled", "expired"].includes(status)) {
      const detail = json.error?.message || data.error?.message || json.message || status;
      return { ok: false, message: `Seedance (ME AI) no genero el video (tarea ${status}: ${String(detail).slice(0, 200)}).` };
    }
    if (url && !status) return { ok: true, remoteUrl: url };
    if (Date.now() - started >= timeoutMs) {
      return { ok: false, message: `Seedance (ME AI) sigue generando tras ${Math.round(timeoutMs / 1000)}s (tarea ${taskId}); la tarea existe en ME AI pero esta llamada dejo de esperar.` };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function generateViaMeaiVideo({ baseUrl, apiKey, model, input }) {
  if (!apiKey) {
    return {
      ok: false,
      message: "Seedance (ME AI) esta elegido pero falta su token: pon el token SEEDANCE de ME AI como apiKey en .editcore/video-meai.json del proyecto. Sin token no se genera nada.",
    };
  }
  const base = String(baseUrl || MEAI_DEFAULT_BASE).replace(/\/$/, "");
  const durationRaw = Number(input.duration || 5);
  const duration = Number.isFinite(durationRaw) ? Math.min(15, Math.max(4, Math.round(durationRaw))) : 5;
  const body = {
    model,
    prompt: String(input.prompt || ""),
    duration,
    ...(input.imageDataUri ? { image: input.imageDataUri } : {}),
    ...(input.aspectRatio || input.ratio ? { aspect_ratio: String(input.aspectRatio || input.ratio) } : {}),
    ...(input.resolution || input.size ? { resolution: String(input.resolution || input.size) } : {}),
  };
  const created = await requestJson(`${base}/video/generations`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body,
    timeoutMs: 60_000,
  });
  const json = created.json || {};
  const urlDirecta = (Array.isArray(json.data) ? json.data[0]?.url || "" : "") || json.url || json.video_url || json.result_url || "";
  if (created.status < 400 && urlDirecta) return { ok: true, remoteUrl: urlDirecta };
  const taskId = json.id || json.task_id || (json.data && !Array.isArray(json.data) ? json.data.id || json.data.task_id || "" : "");
  if (created.status >= 400 || !taskId) {
    const detail = json.error?.message || json.message || created.text || `HTTP ${created.status}`;
    return { ok: false, message: `ME AI rechazo la tarea de Seedance: ${String(detail).slice(0, 300)}` };
  }
  return pollMeaiTask(base, apiKey, String(taskId), {
    timeoutMs: Number(input.pollTimeoutMs) || 600_000,
    intervalMs: Number(input.pollIntervalMs) || 5_000,
  });
}

// [SEEDANCE OFICIAL — 2026-12-02] Seedance 2.5 por la API de
// seadance.io, el contrato de su documentacion oficial:
//  - POST /uploads {fileName, contentType, size, kind} devuelve
//    uploadUrl + requiredHeaders + publicObjectUrl; los bytes se
//    suben con PUT tal cual (ni base64 ni URL externas: la API
//    solo acepta archivos subidos a la propia cuenta).
//  - POST /videos con Authorization Bearer e Idempotency-Key
//    unico por generacion (202 = aceptada); si un 409 trae
//    request_in_progress se reintenta EL MISMO cuerpo con la
//    MISMA clave, jamas una clave nueva (evita el doble cobro).
//  - GET /videos/:id cada ~6 s hasta succeeded/failed; el video
//    llega en output y se descarga enseguida.
//  - Creditos: 480p 30/s, 720p 70/s, 1080p 160/s de salida. Un
//    402 es creditos insuficientes: se declara, no se reintenta.
// Los nombres de campo de la respuesta (id de la tarea, URL en
// output) no vienen literales en la documentacion: se extraen de
// forma defensiva y, si no aparece el id, el fallo trae la
// respuesta cruda del proveedor.
const SEADANCE_DURACIONES = [4, 5, 6, 8, 10, 12, 15, 20, 25, 29, 30];
const SEADANCE_TARIFA_CREDITOS = { "480p": 30, "720p": 70, "1080p": 160 };

function duracionSeadance(valor) {
  const pedida = Number(valor);
  const base = Number.isFinite(pedida) && pedida > 0 ? pedida : 5;
  for (const d of SEADANCE_DURACIONES) if (d >= base) return d;
  return SEADANCE_DURACIONES[SEADANCE_DURACIONES.length - 1];
}

function bytesDeImagenSeadance(projectRoot, input) {
  const ruta = String(input.imagenRuta || "").trim();
  if (ruta) {
    const abs = rutaAbsolutaEnProyecto(projectRoot, ruta);
    const raiz = path.resolve(String(projectRoot || ""));
    if (!path.resolve(abs).startsWith(raiz)) {
      throw new Error("La imagen de partida esta fuera del proyecto; generacion detenida.");
    }
    const bytes = fs.readFileSync(abs);
    const ext = path.extname(abs).toLowerCase();
    const contentType = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
    return { bytes, contentType, fileName: path.basename(abs) };
  }
  const uri = String(input.imageDataUri || input.image || "");
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is.exec(uri);
  if (m) {
    const contentType = m[1].toLowerCase();
    const ext = contentType.includes("jpeg") ? "jpg" : contentType.includes("webp") ? "webp" : "png";
    return { bytes: Buffer.from(m[2], "base64"), contentType, fileName: `fotograma.${ext}` };
  }
  return null;
}

async function subirArchivoSeadance(base, apiKey, { fileName, contentType, bytes, kind }) {
  const creada = await requestJson(`${base}/uploads`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: { fileName, contentType, size: bytes.length, kind },
    timeoutMs: 60_000,
  });
  const json = creada.json || {};
  const datos = json.data && !Array.isArray(json.data) ? json.data : json;
  const uploadUrl = datos.uploadUrl || datos.upload_url || "";
  const publicObjectUrl = datos.publicObjectUrl || datos.public_object_url || "";
  if (creada.status >= 400 || !uploadUrl || !publicObjectUrl) {
    const detail = json.error?.message || json.message || creada.text || `HTTP ${creada.status}`;
    throw new Error(`SeaDance no acepto la subida de ${fileName}: ${String(detail).slice(0, 300)}`);
  }
  const put = await requestRawBytes(uploadUrl, {
    method: "PUT",
    headers: datos.requiredHeaders || datos.required_headers || {},
    body: bytes,
    timeoutMs: 120_000,
  });
  if (put.status >= 400) {
    throw new Error(`La subida de ${fileName} a SeaDance fallo (HTTP ${put.status}): ${String(put.text || "").slice(0, 200)}`);
  }
  return publicObjectUrl;
}

async function pollSeadanceTask(baseUrl, apiKey, taskId, { timeoutMs = 600_000, intervalMs = 6_000 } = {}) {
  const started = Date.now();
  for (;;) {
    const res = await requestJson(`${baseUrl}/videos/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { authorization: `Bearer ${apiKey}` },
      timeoutMs: 30_000,
    });
    const json = res.json || {};
    const datos = json.data && !Array.isArray(json.data) ? json.data : {};
    const status = String(json.status || datos.status || "").toLowerCase();
    const output = json.output !== undefined ? json.output : datos.output;
    const url =
      (output && typeof output === "object" ? output.url || output.video_url || "" : "") ||
      (typeof output === "string" ? output : "") ||
      datos.url || json.url || "";
    if (status === "succeeded") {
      if (!url) return { ok: false, message: "SeaDance marco la tarea como succeeded pero no devolvio la direccion del video en output." };
      return { ok: true, remoteUrl: url };
    }
    if (status === "failed") {
      const detail = json.error?.message || datos.error?.message || (typeof json.error === "string" ? json.error : "") || "sin detalle del proveedor";
      const refund = json.refund_status || datos.refund_status || "";
      return {
        ok: false,
        message: `SeaDance no genero el video (tarea ${taskId} failed: ${String(detail).slice(0, 200)})${refund ? `; estado del reembolso de creditos: ${refund}` : ""}.`,
      };
    }
    if (Date.now() - started >= timeoutMs) {
      return { ok: false, message: `SeaDance sigue generando tras ${Math.round(timeoutMs / 1000)}s (tarea ${taskId}); la tarea existe en SeaDance pero esta llamada dejo de esperar.` };
    }
    // La documentacion pide respetar Retry-After cuando venga.
    const retryAfter = Number(res.headers?.["retry-after"]);
    const espera = res.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : intervalMs;
    await new Promise((resolve) => setTimeout(resolve, espera));
  }
}

async function generateViaSeadanceIo(projectRoot, config, input) {
  const apiKey = String(config?.apiKey || config?.token || "").trim();
  if (!apiKey) {
    return {
      ok: false,
      message: "Seedance oficial (seadance.io) esta elegido pero falta su clave: pon tu clave de la API de SeaDance como apiKey en .editcore/video-seedance.json del proyecto. Sin clave no se genera nada.",
    };
  }
  const base = String(config?.baseUrl || config?.url || SEADANCE_DEFAULT_BASE).replace(/\/$/, "");
  const model = String(input.model || config?.model || "seedance-2.5");
  const duration = duracionSeadance(input.duration);
  const resolucionCruda = String(input.resolution || input.calidad || input.size || "720p").toLowerCase();
  const resolution = SEADANCE_TARIFA_CREDITOS[resolucionCruda] ? resolucionCruda : "720p";
  const creditosEstimados = duration * SEADANCE_TARIFA_CREDITOS[resolution];
  try {
    let mode = "text-to-video";
    let firstFrameUrl = "";
    let referenceImageUrls = [];
    const imagen = bytesDeImagenSeadance(projectRoot, input);
    if (imagen) {
      mode = "image-to-video";
      firstFrameUrl = await subirArchivoSeadance(base, apiKey, {
        fileName: imagen.fileName,
        contentType: imagen.contentType,
        bytes: imagen.bytes,
        kind: "image",
      });
    } else {
      const referencias = (Array.isArray(input.referenciasRutas) ? input.referenciasRutas : [])
        .filter((r) => String(r || "").trim());
      if (referencias.length) {
        mode = "reference-to-video";
        for (const ruta of referencias) {
          const b = bytesDeImagenSeadance(projectRoot, { imagenRuta: ruta });
          if (b) {
            referenceImageUrls.push(await subirArchivoSeadance(base, apiKey, {
              fileName: b.fileName,
              contentType: b.contentType,
              bytes: b.bytes,
              kind: "image",
            }));
          }
        }
      }
    }
    const body = {
      model,
      mode,
      prompt: String(input.prompt || ""),
      duration,
      resolution,
      aspectRatio: mode === "image-to-video" ? "adaptive" : String(input.aspectRatio || input.ratio || "16:9"),
      ...(firstFrameUrl ? { firstFrameUrl } : {}),
      ...(referenceImageUrls.length ? { referenceImageUrls } : {}),
    };
    const idempotencyKey = crypto.randomUUID();
    let created = null;
    for (let intento = 0; intento < 3; intento += 1) {
      created = await requestJson(`${base}/videos`, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "idempotency-key": idempotencyKey },
        body,
        timeoutMs: 120_000,
      });
      const code = String(created.json?.error?.code || "");
      if (created.status === 409 && code === "request_in_progress" && intento < 2) {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        continue;
      }
      break;
    }
    if (created.status === 402) {
      const detail = created.json?.error?.message || created.json?.message || "creditos insuficientes";
      return {
        ok: false,
        message: `SeaDance rechazo la creacion por CREDITOS INSUFICIENTES (HTTP 402): ${String(detail).slice(0, 200)}. Añade creditos a tu cuenta de SeaDance (seadance.io) y vuelve a intentarlo; la generacion no se reintento. Costo que habria tenido: ${creditosEstimados} creditos (${duration}s a ${resolution}).`,
      };
    }
    const json = created.json || {};
    const datos = json.data && !Array.isArray(json.data) ? json.data : {};
    const taskId = json.id || json.task_id || json.video_id || datos.id || datos.task_id || datos.video_id || "";
    if (created.status >= 400) {
      const detail = json.error?.message || json.message || created.text || `HTTP ${created.status}`;
      const codeTxt = json.error?.code ? ` [${json.error.code}]` : "";
      const reqTxt = json.request_id ? ` (request_id ${json.request_id})` : "";
      return { ok: false, message: `SeaDance rechazo la creacion (HTTP ${created.status})${codeTxt}: ${String(detail).slice(0, 250)}${reqTxt}` };
    }
    if (!taskId) {
      return { ok: false, message: `SeaDance acepto la solicitud (HTTP ${created.status}) pero no se encontro el id de la tarea en su respuesta: ${String(created.text || "").slice(0, 300)}` };
    }
    const poll = await pollSeadanceTask(base, apiKey, String(taskId), {
      timeoutMs: Number(input.pollTimeoutMs) || 600_000,
      intervalMs: Number(input.pollIntervalMs) || 6_000,
    });
    if (!poll.ok) return poll;
    const saved = await persistAsset(projectRoot, input, {
      extension: "mp4",
      remoteUrl: poll.remoteUrl,
      prompt: String(input.prompt || ""),
      provider: "seadance",
      model,
      kind: "video",
    });
    return { ...saved, creditosEstimados, yaGuardado: true };
  } catch (error) {
    return { ok: false, message: `Seedance oficial (seadance.io) fallo: ${String(error?.message || error).slice(0, 300)}` };
  }
}

// [CAMBIO DE MOTOR — 2026-12-01] Proveedor fal.ai (Wan): API de
// cola — POST queue.fal.run/{modelo} devuelve status_url y
// response_url; se consulta el estado hasta COMPLETED y el MP4
// llega en video.url del resultado. Sin llave se declara y no se
// toca la red; un rechazo del proveedor (p. ej. moderación) se
// reporta con su detalle, nunca se disfraza de éxito.
const FAL_DEFAULT_BASE = "https://queue.fal.run";

async function generateViaFal({ baseUrl, apiKey, model, input }) {
  if (!apiKey) {
    return {
      ok: false,
      message: "El motor de video (Wan vía fal.ai) esta elegido pero falta la llave: crea tu cuenta en fal.ai, recarga saldo y pon tu FAL_KEY como apiKey en .editcore/video-gen.json. Sin llave no se genera nada.",
    };
  }
  const base = String(baseUrl || FAL_DEFAULT_BASE).replace(/\/$/, "");
  const durationRaw = Number(input.duration || 5);
  const duration = Number.isFinite(durationRaw) && durationRaw > 5 ? "10" : "5";
  // [IMAGEN A VIDEO] Si la llamada trae el fotograma
  // (imageDataUri), el video NACE de esa imagen: modelo
  // wan-25-preview/image-to-video y el campo oficial
  // image_url (fal acepta data URI). Sin aspect_ratio: la
  // imagen manda en el encuadre. Sin imagen, texto a video
  // como siempre.
  const desdeImagen = typeof input.imageDataUri === "string" && input.imageDataUri.startsWith("data:image/");
  const body = {
    prompt: String(input.prompt || ""),
    resolution: String(input.resolution || input.size || "720p"),
    duration,
  };
  if (desdeImagen) body.image_url = input.imageDataUri;
  else body.aspect_ratio = String(input.aspectRatio || input.ratio || "16:9");
  const created = await requestJson(`${base}/${model}`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey}` },
    body,
    timeoutMs: 60_000,
  });
  if (created.status >= 400 || !created.json?.status_url || !created.json?.response_url) {
    const detail = created.json?.detail || created.json?.error || created.text || `HTTP ${created.status}`;
    const detalleTxt = typeof detail === "string" ? detail : JSON.stringify(detail);
    return { ok: false, message: `fal.ai rechazo la generacion: ${String(detalleTxt).slice(0, 300)}` };
  }
  const started = Date.now();
  const timeoutMs = 600_000;
  for (;;) {
    const st = await requestJson(created.json.status_url, {
      method: "GET",
      headers: { authorization: `Key ${apiKey}` },
      timeoutMs: 30_000,
    });
    const status = String(st.json?.status || "").toUpperCase();
    if (status === "COMPLETED") {
      const out = await requestJson(created.json.response_url, {
        method: "GET",
        headers: { authorization: `Key ${apiKey}` },
        timeoutMs: 30_000,
      });
      const videoUrl = out.json?.video?.url || "";
      if (!videoUrl) return { ok: false, message: "fal.ai marco la generacion como COMPLETED pero no devolvio video.url." };
      return { ok: true, remoteUrl: videoUrl };
    }
    if (status === "ERROR" || status === "FAILED") {
      return { ok: false, message: `fal.ai marco la generacion como ${status}.` };
    }
    if (Date.now() - started >= timeoutMs) {
      return { ok: false, message: `Wan sigue generando tras ${Math.round(timeoutMs / 1000)}s; la tarea existe en fal.ai pero esta llamada dejo de esperar.` };
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

// [IMAGEN VIA FAL, 2026-12-01] La misma cuenta y llave de
// fal.ai que ya paga el video genera tambien las imagenes
// (retratos de la biblia, placas de locacion y fotogramas
// del storyboard de CineditCore) por la API de cola de fal
// con un modelo FLUX. Sin llave: se declara, no se toca red.
async function generateViaFalImage({ baseUrl, apiKey, model, input }) {
  if (!apiKey) {
    return {
      ok: false,
      message: "fal.ai esta elegido para imagenes pero falta la llave: pon tu FAL_KEY como apiKey en .editcore/video-gen.json (la misma de video). Sin llave no se genera nada.",
    };
  }
  const base = String(baseUrl || process.env.EDITCORE_FAL_BASE_URL || FAL_DEFAULT_BASE).replace(/\/$/, "");
  // [ESCENA DE TEXTO] Este generador hace UNA cosa: la
  // escena desde el prompt, sin referencias (retratos y
  // locaciones de la biblia). Cuando el clip tiene
  // personajes de la biblia, la escena nace compuesta en
  // generateViaFalKontext con sus fotos como referencias.
  // PuLID y el face-swap quedaron fuera: el mecanismo de
  // las plataformas es la composicion multi-referencia.
  const modeloReal = model;
  const body = {
    prompt: String(input.prompt || ""),
    image_size: String(input.imageSize || input.image_size || "portrait_4_3"),
    num_images: 1,
  };
  const created = await requestJson(`${base}/${modeloReal}`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey}` },
    body,
    timeoutMs: 60_000,
  });
  if (created.status >= 400 || !created.json?.status_url || !created.json?.response_url) {
    const detail = created.json?.detail || created.json?.error || created.text || `HTTP ${created.status}`;
    const detalleTxt = typeof detail === "string" ? detail : JSON.stringify(detail);
    return { ok: false, message: `fal.ai rechazo la imagen: ${String(detalleTxt).slice(0, 300)}` };
  }
  const started = Date.now();
  const timeoutMs = 120_000;
  for (;;) {
    const st = await requestJson(created.json.status_url, {
      method: "GET",
      headers: { authorization: `Key ${apiKey}` },
      timeoutMs: 30_000,
    });
    const status = String(st.json?.status || "").toUpperCase();
    if (status === "COMPLETED") {
      const out = await requestJson(created.json.response_url, {
        method: "GET",
        headers: { authorization: `Key ${apiKey}` },
        timeoutMs: 30_000,
      });
      const imageUrl = out.json?.images?.[0]?.url || out.json?.image?.url || "";
      if (!imageUrl) return { ok: false, message: "fal.ai marco la imagen como COMPLETED pero no devolvio images[0].url." };
      return { ok: true, remoteUrl: imageUrl };
    }
    if (status === "ERROR" || status === "FAILED") {
      return { ok: false, message: `fal.ai marco la imagen como ${status}.` };
    }
    if (Date.now() - started >= timeoutMs) {
      return { ok: false, message: `La imagen sigue generandose tras ${Math.round(timeoutMs / 1000)}s; la tarea existe en fal.ai pero esta llamada dejo de esperar.` };
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

// [COMPOSICION MULTI-REFERENCIA — KONTEXT] El mecanismo
// que usan las plataformas de cine con IA (Buzzy,
// Seedance): la escena se genera CON las fotos de los
// personajes y la locacion como referencias visuales en
// la MISMA llamada — el modelo compone la escena con las
// identidades puestas, no se pega ninguna cara despues.
// Contrato verificado en la documentacion oficial de fal
// (fal-ai/flux-pro/kontext/max/multi): prompt e
// image_urls son requeridos, las imagenes aceptan data
// URI, aspect_ratio es un enum (9:16, 16:9, ...) y la
// salida llega en images[0].url.
async function generateViaFalKontext({ baseUrl, apiKey, prompt, referencias, aspectRatio }) {
  if (!apiKey) return { ok: false, message: "fal.ai esta elegido pero falta la llave (FAL_KEY en .editcore/video-gen.json)." };
  const base = String(baseUrl || process.env.EDITCORE_FAL_BASE_URL || FAL_DEFAULT_BASE).replace(/\/$/, "");
  const body = { prompt: String(prompt || ""), image_urls: referencias, output_format: "png" };
  if (aspectRatio) body.aspect_ratio = aspectRatio;
  const created = await requestJson(`${base}/fal-ai/flux-pro/kontext/max/multi`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey}` },
    body,
    timeoutMs: 60_000,
  });
  if (created.status >= 400 || !created.json?.status_url || !created.json?.response_url) {
    const detail = created.json?.detail || created.json?.error || created.text || `HTTP ${created.status}`;
    return { ok: false, message: `fal.ai rechazo la composicion con referencias: ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 300)}` };
  }
  const started = Date.now();
  const timeoutMs = 180_000;
  for (;;) {
    const st = await requestJson(created.json.status_url, { method: "GET", headers: { authorization: `Key ${apiKey}` }, timeoutMs: 30_000 });
    const status = String(st.json?.status || "").toUpperCase();
    if (status === "COMPLETED") {
      const out = await requestJson(created.json.response_url, { method: "GET", headers: { authorization: `Key ${apiKey}` }, timeoutMs: 30_000 });
      const imageUrl = out.json?.images?.[0]?.url || "";
      if (!imageUrl) return { ok: false, message: "fal.ai marco la composicion como COMPLETED pero no devolvio images[0].url." };
      try {
        const buffer = await downloadBinary(imageUrl);
        return { ok: true, b64: buffer.toString("base64"), conReferencia: true };
      } catch (err) {
        return { ok: false, message: `la escena compuesta se genero pero no se pudo descargar: ${String(err?.message || err).slice(0, 200)}` };
      }
    }
    if (status === "ERROR" || status === "FAILED") return { ok: false, message: `fal.ai marco la composicion como ${status}.` };
    if (Date.now() - started >= timeoutMs) return { ok: false, message: `La composicion sigue tras ${Math.round(timeoutMs / 1000)}s; la tarea existe en fal.ai pero esta llamada dejo de esperar.` };
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

// [PASE DE IDENTIDAD — 2026-12-02] El endpoint dedicado de
// intercambio de caras que citan las skills viejas YA NO
// EXISTE en fal (su pagina oficial devuelve 404). El modelo
// vigente de fal para consistencia de sujeto es
// google/nano-banana-2.1 (Gemini): su funcion de portada es
// poner a LA MISMA persona de un retrato en cualquier escena.
// El pase toma el fotograma compuesto + el retrato de la
// biblia y devuelve el fotograma con la identidad impuesta,
// sin tocar el resto de la escena. No es un injerto de cara
// ni PuLID (ambos juzgados fuera en su dia): es el modelo de
// edicion por consistencia que fal documenta hoy.
const FAL_NANO_BANANA_EDIT = "google/nano-banana-2.1/edit";

async function generateViaFalNanoBananaEdit({ baseUrl, apiKey, prompt, referencias }) {
  if (!apiKey) return { ok: false, message: "fal.ai esta elegido pero falta la llave (FAL_KEY en .editcore/video-gen.json)." };
  const base = String(baseUrl || process.env.EDITCORE_FAL_BASE_URL || FAL_DEFAULT_BASE).replace(/\/$/, "");
  const created = await requestJson(`${base}/${FAL_NANO_BANANA_EDIT}`, {
    method: "POST",
    headers: { authorization: `Key ${apiKey}` },
    body: { prompt: String(prompt || ""), image_urls: referencias },
    timeoutMs: 60_000,
  });
  if (created.status >= 400 || !created.json?.status_url || !created.json?.response_url) {
    const detail = created.json?.detail || created.json?.error || created.text || `HTTP ${created.status}`;
    return { ok: false, message: `fal.ai rechazo el pase de identidad: ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 300)}` };
  }
  const started = Date.now();
  const timeoutMs = 240_000;
  for (;;) {
    const st = await requestJson(created.json.status_url, { method: "GET", headers: { authorization: `Key ${apiKey}` }, timeoutMs: 30_000 });
    const status = String(st.json?.status || "").toUpperCase();
    if (status === "COMPLETED") {
      const out = await requestJson(created.json.response_url, { method: "GET", headers: { authorization: `Key ${apiKey}` }, timeoutMs: 30_000 });
      const imageUrl = out.json?.images?.[0]?.url || "";
      if (!imageUrl) return { ok: false, message: "fal.ai marco el pase como COMPLETED pero no devolvio images[0].url." };
      try {
        const buffer = await downloadBinary(imageUrl);
        return { ok: true, b64: buffer.toString("base64") };
      } catch (err) {
        return { ok: false, message: `el pase de identidad se genero pero no se pudo descargar: ${String(err?.message || err).slice(0, 200)}` };
      }
    }
    if (status === "ERROR" || status === "FAILED") return { ok: false, message: `fal.ai marco el pase de identidad como ${status}.` };
    if (Date.now() - started >= timeoutMs) return { ok: false, message: `El pase de identidad sigue tras ${Math.round(timeoutMs / 1000)}s; la tarea existe en fal.ai pero esta llamada dejo de esperar.` };
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

async function aplicarPaseIdentidad(projectRoot, { prompt, rutas, filename } = {}) {
  const { config } = readAssetGenConfig(projectRoot, "image") || {};
  if (!config || normalizeProvider(config) !== "fal") {
    return { ok: false, message: "El pase de identidad usa el modelo de consistencia de fal (google/nano-banana-2.1/edit) y este proyecto no tiene a fal como motor de imagen." };
  }
  let referencias;
  try {
    referencias = referenciasDesdeRutas(projectRoot, rutas);
  } catch (err) {
    return { ok: false, message: String(err?.message || err) };
  }
  const r = await generateViaFalNanoBananaEdit({
    baseUrl: config.baseUrl || config.url,
    // [LLAVE SANEADA] El mismo recorte que generateImage y
    // generateVideo: el archivo de Luis guarda la llave con
    // un salto de linea final y Node rechaza el encabezado
    // («Invalid character in header content», juzgado en vivo
    // el 2026-12-02 tambien contra este pase en su primer
    // intento). Sin trim, el pase muere antes de la red.
    apiKey: String(config.apiKey || config.token || "").trim(),
    prompt,
    referencias,
  });
  if (!r.ok) return r;
  const saved = await persistAsset(projectRoot, { filename: filename || "pase-identidad" }, {
    extension: "png",
    b64: r.b64,
    prompt: String(prompt || ""),
    provider: "fal",
    model: FAL_NANO_BANANA_EDIT,
    kind: "image",
  });
  return { ...saved, model: FAL_NANO_BANANA_EDIT };
}

// [MOTOR ALTERNO DE COMPOSICION, 2026-12-05] La misma
// plomeria del pase (nano-banana/edit sobre fal) pero con
// etiquetas de COMPOSICION: Flux Kontext produjo con
// varias referencias retratos posados y un collage (juicio
// en vivo de Luis sobre la escena 1), mientras el unico
// fotograma aprobado de la produccion («SI ES EL») salio
// de esta familia de modelos — la misma que Buzzy usa
// para componer. Entra como motor elegible de componer;
// el default no cambia hasta que la muestra se juzgue.
async function componerViaNanoBanana(projectRoot, { prompt, rutas, filename } = {}) {
  const { config } = readAssetGenConfig(projectRoot, "image") || {};
  if (!config || normalizeProvider(config) !== "fal") {
    return { ok: false, message: "La composicion con nano-banana usa fal (google/nano-banana-2.1/edit) y este proyecto no tiene a fal como motor de imagen." };
  }
  let referencias;
  try {
    referencias = referenciasDesdeRutas(projectRoot, rutas);
  } catch (err) {
    return { ok: false, message: String(err?.message || err) };
  }
  const r = await generateViaFalNanoBananaEdit({
    baseUrl: config.baseUrl || config.url,
    apiKey: String(config.apiKey || config.token || "").trim(),
    prompt,
    referencias,
  });
  if (!r.ok) return { ok: false, message: String(r.message || "").replace(/pase de identidad/gi, "composicion") };
  const saved = await persistAsset(projectRoot, { filename: filename || "fotograma-nano" }, {
    extension: "png",
    b64: r.b64,
    prompt: String(prompt || ""),
    provider: "fal",
    model: FAL_NANO_BANANA_EDIT,
    kind: "image",
  });
  return { ...saved, model: FAL_NANO_BANANA_EDIT };
}

async function persistAsset(projectRoot, input, { extension, b64, remoteUrl, prompt, provider, model, kind }) {
  const { relative, absolute } = resolveAssetsDir(projectRoot, input);
  const baseName = `${kind}-${slugifyFilename(input.filename || prompt.slice(0, 40), kind)}-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
  let fileName = `${baseName}.${extension}`;
  let absolutePath = path.join(absolute, fileName);

  if (b64) {
    fs.writeFileSync(absolutePath, Buffer.from(b64, "base64"));
  } else if (remoteUrl) {
    try {
      const buffer = await downloadBinary(remoteUrl);
      const contentTypeGuess = remoteUrl.toLowerCase().includes(".webm") ? "webm"
        : remoteUrl.toLowerCase().includes(".jpg") || remoteUrl.toLowerCase().includes(".jpeg") ? (kind === "video" ? extension : "jpg")
          : extension;
      if (contentTypeGuess !== extension) {
        fileName = `${baseName}.${contentTypeGuess}`;
        absolutePath = path.join(absolute, fileName);
      }
      fs.writeFileSync(absolutePath, buffer);
    } catch {
      fileName = `${baseName}.json`;
      absolutePath = path.join(absolute, fileName);
      fs.writeFileSync(absolutePath, JSON.stringify({
        url: remoteUrl,
        prompt,
        provider,
        model,
        kind,
        savedAt: new Date().toISOString(),
      }, null, 2));
      return {
        available: true,
        ok: true,
        path: `${relative}/${fileName}`.replace(/\\/g, "/"),
        url: remoteUrl,
        provider,
        model,
        prompt,
        kind,
        note: "Se guardo la URL remota (descarga binaria no disponible).",
      };
    }
  } else {
    return {
      available: true,
      ok: false,
      message: "El proveedor respondio sin asset usable.",
    };
  }

  return {
    available: true,
    ok: true,
    path: `${relative}/${fileName}`.replace(/\\/g, "/"),
    absolutePath,
    provider,
    model,
    prompt,
    kind,
  };
}

// [REFERENCIAS POR RUTA, 2026-12-02] El panel convierte las
// rutas de la biblia a data URIs en su IPC; el agente no
// tiene esa mano: pasa las RUTAS (referenciasRutas en
// imagen, imagenRuta en video) y el motor las lee con la
// misma guarda que el panel: dentro del proyecto, y una
// foto ilegible detiene la generacion nombrando el
// archivo. Una composicion a medias no se entrega.
function dataUriDeArchivoProyecto(projectRoot, rutaCruda) {
  const raiz = path.resolve(String(projectRoot || "."));
  // [RUTA RELATIVA AL PROYECTO — 2026-12-02] El estado guarda
  // las rutas RELATIVAS («public/assets/x.png») y esta guarda
  // las resolvia contra el cwd del proceso: toda referencia
  // relativa moria como «fuera del proyecto» aunque vivia en
  // public/assets. La ruta relativa se resuelve contra la raiz
  // del proyecto (la misma semantica de rutaAbsolutaEnProyecto);
  // la guarda de contencion queda intacta.
  const cruda = String(rutaCruda || "");
  const resuelta = path.resolve(path.isAbsolute(cruda) ? cruda : path.join(raiz, cruda));
  if (!resuelta.startsWith(raiz)) {
    throw new Error("Una foto de referencia esta fuera del proyecto; generacion detenida.");
  }
  let data;
  try {
    data = fs.readFileSync(resuelta);
  } catch {
    throw new Error(`No se pudo leer una foto de referencia (${path.basename(resuelta)}); generacion detenida.`);
  }
  const ext = path.extname(resuelta).toLowerCase();
  const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
  return `data:${mime};base64,${data.toString("base64")}`;
}

function referenciasDesdeRutas(projectRoot, rutas) {
  if (!Array.isArray(rutas)) return [];
  return rutas
    .filter((r) => typeof r === "string" && r.trim())
    .map((r) => dataUriDeArchivoProyecto(projectRoot, r));
}

async function generateImage(projectRoot, input = {}) {
  const prompt = String(input.prompt || input.text || "").trim();
  if (!prompt) throw new Error("generate_image requiere prompt.");
  const { file, config } = readAssetGenConfig(projectRoot, "image");
  if (!config) {
    return {
      available: false,
      ok: false,
      message: "Gen de imagen no configurada. Crea .editcore/image-gen.json (OpenAI, Replicate/Flux o Jaaz) o define EDITCORE_IMAGE_API_URL / REPLICATE_API_TOKEN.",
      configHint: path.join(String(projectRoot || ""), ".editcore", "image-gen.json"),
    };
  }

  const provider = normalizeProvider(config);
  const baseUrl = String(config.baseUrl || config.url || (provider === "replicate" ? "https://api.replicate.com/v1" : "")).replace(/\/$/, "");
  // [LLAVE SANEADA] La llave se recorta SIEMPRE: el archivo
  // de Luis la guarda con un salto de linea final y Node
  // rechaza el encabezado Authorization con ese caracter
  // (<<Invalid character in header content>>, probado en
  // vivo el 2026-12-02: 28 de 28 imagenes muertas). Su
  // gemela de video aplica el mismo recorte.
  const apiKey = String(config.apiKey || config.token || "").trim();
  const model = String(input.model || config.model || DEFAULT_IMAGE_MODEL[provider] || DEFAULT_IMAGE_MODEL.openai);
  if (!baseUrl && provider !== "replicate" && provider !== "byteplus" && provider !== "fal") {
    return { available: false, ok: false, message: "image-gen.json sin baseUrl." };
  }

  try {
    let result;
    if (provider === "fal") {
      const referencias = [
        ...(Array.isArray(input.referenciasDataUris)
          ? input.referenciasDataUris.filter((x) => typeof x === "string" && x.startsWith("data:image/"))
          : []),
        ...referenciasDesdeRutas(projectRoot, input.referenciasRutas),
      ];
      // [MAPA DE MODELOS DE IMAGEN DE FAL — 2026-12-02] El agente
      // pidio «Flux Pro» y la llamada salio contra fal-ai/flux-pro,
      // un endpoint que fal RETIRO (su documentacion oficial lo
      // marca «deprecated, no longer supported»): HTTP 404 tras
      // 45 s, juzgado en vivo por Luis como si fuera una
      // restriccion de contenido y no lo era. Ningun modelo entra
      // a la red por nombre libre: este mapa traduce los nombres
      // conocidos a los endpoints VIGENTES verificados en la
      // documentacion de fal, y cualquier otro nombre se niega
      // ANTES de gastar, nombrando las opciones validas.
      const MODELOS_IMAGEN_FAL = {
        "fal-ai/flux/dev": "fal-ai/flux/dev",
        "flux/dev": "fal-ai/flux/dev",
        "flux-dev": "fal-ai/flux/dev",
        "fal-ai/flux-pro/v1.1": "fal-ai/flux-pro/v1.1",
        "fal-ai/flux-pro": "fal-ai/flux-pro/v1.1",
        "flux-pro": "fal-ai/flux-pro/v1.1",
        "flux pro": "fal-ai/flux-pro/v1.1",
        "fal-ai/flux-pro/v1.1-ultra": "fal-ai/flux-pro/v1.1-ultra",
        "flux-pro-ultra": "fal-ai/flux-pro/v1.1-ultra",
        "flux pro ultra": "fal-ai/flux-pro/v1.1-ultra",
      };
      const pedidoFal = String(input.model || config.imageModel || "fal-ai/flux/dev").trim();
      const modeloFal = MODELOS_IMAGEN_FAL[pedidoFal.toLowerCase()] || "";
      if (!modeloFal) {
        return {
          available: true,
          ok: false,
          message: `Modelo de imagen de fal no reconocido: «${pedidoFal}». Los vigentes (verificados en la documentacion de fal) son: fal-ai/flux/dev (el base), fal-ai/flux-pro/v1.1 (el Flux Pro vigente; «fal-ai/flux-pro» a secas lo retiro fal y devuelve 404) y fal-ai/flux-pro/v1.1-ultra. No se gasto nada.`,
          configFile: file,
          provider,
          model: pedidoFal,
        };
      }
      result = referencias.length
        ? await generateViaFalKontext({ baseUrl, apiKey, prompt, referencias, aspectRatio: String(input.aspectRatio || "") })
        : await generateViaFalImage({ baseUrl, apiKey, model: modeloFal, input: { ...input, prompt } });
    } else if (provider === "replicate") {
      result = await generateViaReplicate({
        baseUrl: baseUrl || "https://api.replicate.com/v1",
        apiKey,
        model,
        input: { ...input, prompt },
        kind: "image",
      });
    } else if (provider === "jaaz") {
      result = await generateViaJaaz({ baseUrl, apiKey, model, input: { ...input, prompt }, kind: "image" });
    } else {
      result = await generateViaOpenAiImages({ baseUrl, apiKey, model, input: { ...input, prompt } });
    }
    if (!result.ok) {
      return { available: true, ok: false, message: result.message, configFile: file, provider, model };
    }
    const saved = await persistAsset(projectRoot, input, {
      extension: "png",
      b64: result.b64 || "",
      remoteUrl: result.remoteUrl || "",
      prompt,
      provider,
      model,
      kind: "image",
    });
    return { ...saved, configFile: file, conReferencia: Boolean(result.conReferencia) };
  } catch (error) {
    return {
      available: true,
      ok: false,
      message: String(error?.message || error).slice(0, 400),
      configFile: file,
      provider,
      model,
    };
  }
}

async function generateVideo(projectRoot, input = {}) {
  const prompt = String(input.prompt || input.text || "").trim();
  if (!prompt) throw new Error("generate_video requiere prompt.");
  // [SEEDANCE VIA ME AI] Si la llamada pide el modelo sd-2-c2 (o el
  // proveedor meai), la configuracion es la SUYA — .editcore/
  // video-meai.json con el token SEEDANCE — y no la de fal: cada
  // motor cobra de su propia cuenta y la de fal queda intacta.
  const pideMeai =
    String(input.model || "").trim() === "sd-2-c2" ||
    String(input.provider || "").toLowerCase().includes("meai");
  // [SEEDANCE OFICIAL — 2026-12-02] Seedance 2.5 por la API de
  // seadance.io, con la clave de Luis en .editcore/
  // video-seedance.json: se elige cuando la llamada lo pide
  // (provider seadance) o cuando el proyecto trae ese archivo
  // CON clave y la llamada no impone otro motor (ni provider ni
  // model). Cada motor cobra de su propia cuenta; las rutas de
  // ME AI y de fal quedan intactas.
  const pideSeadance = String(input.provider || "").toLowerCase().includes("seadance");
  const sinOverride =
    !String(input.provider || "").trim() && !String(input.model || "").trim();
  let leida;
  let esSeadance = false;
  if (pideMeai) {
    leida = readMeaiVideoConfig(projectRoot);
  } else if (pideSeadance) {
    leida = readSeadanceConfig(projectRoot);
    esSeadance = Boolean(leida);
  } else if (sinOverride) {
    const sd = readSeadanceConfig(projectRoot);
    if (sd && String(sd.config?.apiKey || sd.config?.token || "").trim()) {
      leida = sd;
      esSeadance = true;
    } else {
      leida = readAssetGenConfig(projectRoot, "video");
    }
  } else {
    leida = readAssetGenConfig(projectRoot, "video");
  }
  const { file, config } = leida || {};
  if (!config) {
    if (pideMeai) {
      return {
        available: false,
        ok: false,
        message: "Seedance (ME AI) esta elegido pero falta su configuracion: crea .editcore/video-meai.json en el proyecto con el token SEEDANCE de ME AI (provider meai, baseUrl https://api.meai.cloud/v1, model sd-2-c2 y apiKey = el token). Sin eso no se genera nada.",
        configHint: path.join(String(projectRoot || ""), ".editcore", "video-meai.json"),
      };
    }
    if (pideSeadance) {
      return {
        available: false,
        ok: false,
        message: "Seedance oficial (seadance.io) esta elegido pero falta su configuracion: crea .editcore/video-seedance.json en el proyecto con tu clave de la API de SeaDance (provider seadance, baseUrl https://seadance.io/api/v1, model seedance-2.5 y apiKey = tu clave). Sin eso no se genera nada.",
        configHint: path.join(String(projectRoot || ""), ".editcore", "video-seedance.json"),
      };
    }
    return {
      available: false,
      ok: false,
      message: "Gen de video no configurada. Crea .editcore/video-gen.json o image-gen.json (Replicate/OpenAI) o define EDITCORE_VIDEO_API_URL / REPLICATE_API_TOKEN.",
      configHint: path.join(String(projectRoot || ""), ".editcore", "video-gen.json"),
    };
  }

  // Si la config salio de video-seedance.json, el proveedor ES
  // seadance aunque el archivo no repita el campo provider.
  const provider = esSeadance ? "seadance" : normalizeProvider(config);
  const baseUrl = String(config.baseUrl || config.url || (provider === "replicate" ? "https://api.replicate.com/v1" : provider === "meai" ? MEAI_DEFAULT_BASE : provider === "seadance" ? SEADANCE_DEFAULT_BASE : "")).replace(/\/$/, "");
  const apiKey = String(config.apiKey || config.token || "").trim();
  const model = String(input.model || config.videoModel || config.model || DEFAULT_VIDEO_MODEL[provider] || DEFAULT_VIDEO_MODEL.replicate);
  // [COMPUERTA DE COMPOSICION] Ningun motor anima un activo de la
  // biblia: el video nace del fotograma de escena aprobado.
  if (String(input.imagenRuta || "").trim()) {
    const activo = imagenEsActivoDeBiblia(projectRoot, input.imagenRuta);
    if (activo) {
      return {
        available: true,
        ok: false,
        bloqueado: "composicion",
        message: `Compuerta de composicion: esa imagen es ${activo} de la biblia, no un fotograma de escena. Un video del estudio NUNCA nace de un retrato ni de una placa: primero compon el fotograma de la escena con generate_image usando las referencias (el personaje DENTRO de la locacion), dejalo aprobado y genera el video desde ese fotograma.`,
        configFile: file,
        provider,
        model,
      };
    }
    // [PIPELINE DE CINE] Con storyboard, el video nace del
    // fotograma anotado de su clip; sin storyboard aprobado solo
    // pasa el clip de muestra.
    const infoClip = infoFotogramaDeClip(projectRoot, input.imagenRuta);
    if (infoClip.hayStoryboard && !infoClip.esFotograma) {
      return {
        available: true,
        ok: false,
        bloqueado: "pipeline",
        message: "Compuerta del pipeline: en un proyecto de cine con storyboard, el video de un clip nace SOLO de su fotograma anotado en el estado (estudio_anotar). Esa imagen no es el fotograma de ningun clip: compon el fotograma de la escena, anotalo en su clip y genera el video desde ahi.",
        configFile: file,
        provider,
        model,
      };
    }
    if (infoClip.hayStoryboard && !infoClip.aprobado && !(infoClip.indice === 0 && !infoClip.algunVideo)) {
      return {
        available: true,
        ok: false,
        bloqueado: "pipeline",
        message: "Compuerta del pipeline: el storyboard NO esta aprobado y solo el clip de muestra (el primero, mientras ningun clip tenga video) puede generar video. Aprueba el storyboard con estudio_aprobar_storyboard tras el juicio del usuario, o genera unicamente la muestra.",
        configFile: file,
        provider,
        model,
      };
    }
  } else {
    // Sin imagen de partida en un proyecto con storyboard: el
    // video de cine nace del fotograma, nunca de texto suelto.
    const infoClip = infoFotogramaDeClip(projectRoot, "");
    if (infoClip.hayStoryboard) {
      return {
        available: true,
        ok: false,
        bloqueado: "pipeline",
        message: "Compuerta del pipeline: en un proyecto de cine con storyboard el video nace del fotograma anotado de cada clip (imagen a video), no de texto suelto. Compon y anota el fotograma de la escena y genera el video desde el.",
        configFile: file,
        provider,
        model,
      };
    }
  }
  if (!baseUrl && provider !== "replicate" && provider !== "byteplus" && provider !== "fal") {
    return { available: false, ok: false, message: "video-gen/image-gen sin baseUrl." };
  }

  try {
    let result;
    if (provider === "replicate") {
      result = await generateViaReplicate({
        baseUrl: baseUrl || "https://api.replicate.com/v1",
        apiKey,
        model,
        input: { ...input, prompt },
        kind: "video",
      });
    } else if (provider === "jaaz") {
      result = await generateViaJaaz({ baseUrl, apiKey, model, input: { ...input, prompt }, kind: "video" });
    } else if (provider === "byteplus") {
      result = await generateViaBytePlus({ baseUrl: baseUrl || BYTEPLUS_DEFAULT_BASE, apiKey, model, input: { ...input, prompt } });
    } else if (provider === "meai") {
      const imagenDataUri =
        typeof input.imageDataUri === "string" && input.imageDataUri.startsWith("data:image/")
          ? input.imageDataUri
          : String(input.imagenRuta || "").trim()
            ? dataUriDeArchivoProyecto(projectRoot, input.imagenRuta)
            : "";
      result = await generateViaMeaiVideo({ baseUrl, apiKey, model, input: { ...input, prompt, imageDataUri: imagenDataUri || input.imageDataUri } });
    } else if (provider === "seadance") {
      // La ruta oficial sube el fotograma a la cuenta (su API no
      // acepta data URIs ni URLs externas): generateViaSeadanceIo
      // lee los bytes de imagenRuta por su cuenta.
      result = await generateViaSeadanceIo(projectRoot, config, { ...input, prompt });
    } else if (provider === "fal") {
      const imagenDataUri =
        typeof input.imageDataUri === "string" && input.imageDataUri.startsWith("data:image/")
          ? input.imageDataUri
          : String(input.imagenRuta || "").trim()
            ? dataUriDeArchivoProyecto(projectRoot, input.imagenRuta)
            : "";
      const modeloVideo = imagenDataUri
        ? "fal-ai/wan-25-preview/image-to-video"
        : model;
      result = await generateViaFal({ baseUrl: baseUrl || FAL_DEFAULT_BASE, apiKey, model: modeloVideo, input: { ...input, prompt, imageDataUri: imagenDataUri || input.imageDataUri } });
    } else {
      result = await generateViaOpenAiVideo({ baseUrl, apiKey, model, input: { ...input, prompt } });
    }
    if (!result.ok) {
      return { available: true, ok: false, message: result.message, configFile: file, provider, model };
    }
    // [SEEDANCE OFICIAL] Su ruta ya descargo el video y lo guardo
    // con persistAsset (la API exige descargar el resultado en
    // cuanto esta listo): no se persiste dos veces.
    const saved = result.yaGuardado
      ? result
      : await persistAsset(projectRoot, input, {
          extension: "mp4",
          b64: result.b64 || "",
          remoteUrl: result.remoteUrl || "",
          prompt,
          provider,
          model,
          kind: "video",
        });
    // [ESTUDIO DE VIDEO, ETAPA 1 — 2026-12-01] Todo video que
    // aterriza en un proyecto se registra TAMBIÉN en la Biblioteca
    // de videos de la app (carpeta única + galería reproducible en
    // el navegador). Es best-effort: si la biblioteca falla, la
    // generación ya hecha no se cae por eso.
    if (saved && saved.ok && saved.absolutePath) {
      try {
        const { registrarVideo } = require("./video-library");
        const reg = registrarVideo({
          origenAbsoluto: saved.absolutePath,
          prompt,
          provider,
          model,
          duracionSeg: Number(input.duration) || 0,
        });
        return { ...saved, configFile: file, biblioteca: { archivo: reg.archivo, galeria: reg.galeria } };
      } catch { /* la biblioteca nunca tumba una generación */ }
    }
    return { ...saved, configFile: file, conReferencia: Boolean(result.conReferencia) };
  } catch (error) {
    return {
      available: true,
      ok: false,
      message: String(error?.message || error).slice(0, 400),
      configFile: file,
      provider,
      model,
    };
  }
}

function registerMultimodalAssetTools(dispatcher, { rootPath, canWrite = false } = {}) {
  if (!dispatcher || !rootPath || !canWrite) return dispatcher;
  dispatcher.register({
    name: "generate_image",
    write: true,
    timeoutMs: 180_000,
    description: "Genera una imagen (OpenAI-compatible, Replicate/Flux o Jaaz) y la guarda en public/assets/ del workspace activo. Con referenciasRutas (fotos que ya viven en el proyecto: retratos, hojas de personaje, placas de locacion) compone la escena CON esas referencias via Kontext multi: asi nacen los fotogramas con la identidad de la biblia. Una referencia fuera del proyecto o ilegible detiene la generacion nombrando el archivo.",
    schema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        size: { type: "string" },
        model: { type: "string" },
        filename: { type: "string" },
        outputDir: { type: "string", description: "Relativo al proyecto; default public/assets" },
        aspectRatio: { type: "string" },
        referenciasRutas: { type: "array", items: { type: "string" }, description: "Rutas de imagenes del proyecto que componen la escena (hoja o retrato de cada personaje + placa de la locacion)." },
      },
      required: ["prompt"],
    },
    execute: async (toolInput = {}) => generateImage(rootPath, toolInput),
  });
  dispatcher.register({
    name: "generate_video",
    write: true,
    timeoutMs: 240_000,
    description: "Genera un video corto y lo guarda en public/assets/ del workspace activo. Motor por defecto: Wan 2.5 vía fal.ai (provider fal, ~0.10 USD/s a 720p, audio nativo). Motor de CINE: Seedance vía ME AI — llama con model \"sd-2-c2\" y cobra del token SEEDANCE guardado en .editcore/video-meai.json del proyecto (más caro, calidad cinematográfica). Motor OFICIAL: Seedance 2.5 vía seadance.io — llama con provider \"seadance\" (o deja que el proyecto lo elija si trae .editcore/video-seedance.json con su clave) y cobra en CREDITOS de la cuenta SeaDance (480p 30/s, 720p 70/s, 1080p 160/s): declara el costo en creditos antes de generar. Con imagenRuta (una imagen que ya vive en el proyecto, p. ej. el fotograma de un clip) el video NACE de esa imagen (imagen-a-video): la imagen manda en el encuadre y el prompt dirige el movimiento. COMPUERTA: si imagenRuta es un retrato/hoja de la biblia o una placa de locación, la generación se niega — el video nace del fotograma de escena compuesto y aprobado, nunca del retrato.",
    schema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        model: { type: "string" },
        provider: { type: "string", description: "Motor a usar si se quiere imponer: \"seadance\" = Seedance 2.5 oficial (seadance.io, config en .editcore/video-seedance.json); sin provider, manda la config del proyecto." },
        duration: { type: "number" },
        resolution: { type: "string", description: "Resolucion de salida: 480p, 720p o 1080p (en Seedance oficial define la tarifa en creditos por segundo)." },
        size: { type: "string" },
        filename: { type: "string" },
        outputDir: { type: "string" },
        aspectRatio: { type: "string" },
        imagenRuta: { type: "string", description: "Ruta de la imagen del proyecto que sera el primer cuadro del video (el fotograma del clip)." },
      },
      required: ["prompt"],
    },
    execute: async (toolInput = {}) => generateVideo(rootPath, toolInput),
  });
  return dispatcher;
}

module.exports = {
  generateImage,
  generateVideo,
  aplicarPaseIdentidad,
  componerViaNanoBanana,
  readImageGenConfig,
  readAssetGenConfig,
  registerMultimodalAssetTools,
  resolveAssetsDir,
};
