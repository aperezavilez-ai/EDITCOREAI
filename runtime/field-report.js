"use strict";

// ============================================================
// [FASE 3 · PUNTO 2 — REPORTE OPT-IN DE ERRORES, 2026-12-15]
// Reporte de errores propio y opt-in: cuando algo falla, la
// app puede avisar al servidor de EditCoreAI con un evento
// ANÓNIMO (tipo de fallo, versión, superficie y un código
// corto). NADA de contenido del usuario: ni mensajes, ni
// rutas, ni textos de error — los mensajes de error pueden
// traer rutas con el nombre del usuario, por eso jamás se
// envían; solo viaja el código/nombre ya saneado.
//
// Opt-in REAL, apagado de fábrica:
// - La preferencia vive en userData/field-report.json y nace
//   en false. Sin opt-in no se encola NADA (no es "se guarda
//   por si acaso": no se guarda).
// - Al desactivarlo se borra la cola pendiente: lo que no se
//   va a enviar no se conserva.
// - La cola vive en userData/field-events-queue.jsonl con
//   tope de tamaño; al arrancar (y cuando main lo pida) se
//   vacía contra Supabase (tabla field_events, inserción con
//   la clave pública y RLS de solo-inserción: la app puede
//   dejar eventos, jamás leerlos).
//
// Regla de oro (la misma del Punto 1): REPORTAR JAMÁS TUMBA
// LA APP. Todo va envuelto en try/catch; si el disco o la red
// fallan, el evento se queda en cola o se pierde, y la app
// sigue como si nada.
// ============================================================

const fs = require("node:fs");
const path = require("node:path");

const QUEUE_NAME = "field-events-queue.jsonl";
const PREFS_NAME = "field-report.json";
// Tope de la cola: ~200 KB. Un evento son ~200 bytes: mil
// eventos encolados cubren semanas de fallos sin red; más
// allá, se descartan los nuevos (el dato de campo es
// estadístico, no un archivo legal).
const MAX_QUEUE_BYTES = 200_000;
const MAX_POR_ENVIO = 100;

const TIPOS = new Set(["crash", "renderer_caido", "turno_fallido", "presupuesto_excedido", "actividad_semanal"]);
const SUPERFICIES = new Set(["main", "renderer", "kernel", "nube"]);

// Código corto y seguro: letras, dígitos, punto, guion y
// guion bajo, máx. 64. Cualquier otra cosa (espacios, rutas,
// mensajes) se reduce a "desconocido": el código identifica
// la CLASE del fallo, nunca su contenido.
function sanitizeCodigo(valor) {
  const texto = String(valor || "").trim();
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(texto)) return texto;
  return "desconocido";
}

function sanitizeSuperficie(valor) {
  const texto = String(valor || "").trim().toLowerCase();
  return SUPERFICIES.has(texto) ? texto : "main";
}

// El detalle solo admite números y booleanos con claves de
// token seguro (máx. 8): conteos y mediciones. Las cadenas
// se descartan siempre — una cadena aquí sería una puerta
// para que se cuele contenido del usuario.
function sanitizeDetalle(detalle) {
  const out = {};
  if (!detalle || typeof detalle !== "object") return out;
  for (const [clave, valor] of Object.entries(detalle)) {
    if (Object.keys(out).length >= 8) break;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(clave)) continue;
    if (typeof valor === "number" && Number.isFinite(valor)) out[clave] = valor;
    else if (typeof valor === "boolean") out[clave] = valor;
  }
  return out;
}

function createFieldReporter(options = {}) {
  const dir = String(options.dir || "");
  const version = String(options.version || "");
  const cloud = options.cloud && typeof options.cloud === "object" ? options.cloud : {};
  const fetchImpl = typeof options.fetchImpl === "function"
    ? options.fetchImpl
    : (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
  const queuePath = dir ? path.join(dir, QUEUE_NAME) : "";
  const prefsPath = dir ? path.join(dir, PREFS_NAME) : "";

  function leerPrefs() {
    try {
      const data = JSON.parse(fs.readFileSync(prefsPath, "utf8"));
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }

  function getOptIn() {
    return leerPrefs().optIn === true;
  }

  function setOptIn(valor) {
    const activo = valor === true;
    try {
      fs.mkdirSync(dir, { recursive: true });
      // Se conserva el resto de la preferencia (p. ej. la
      // última semana de actividad registrada): este archivo
      // es del módulo, no solo del interruptor.
      fs.writeFileSync(prefsPath, JSON.stringify({ ...leerPrefs(), optIn: activo }), "utf8");
    } catch { /* la preferencia que no se pudo guardar no tumba la app */ }
    if (!activo) {
      // Opt-out: la cola pendiente se borra. Lo que no se va
      // a enviar no se conserva.
      try { fs.rmSync(queuePath, { force: true }); } catch { /* ignore */ }
    }
    return activo;
  }

  function queueBytes() {
    try { return fs.statSync(queuePath).size; } catch { return 0; }
  }

  function report(tipo, datos = {}) {
    try {
      if (!getOptIn()) return false;
      if (!TIPOS.has(tipo) || !queuePath) return false;
      if (queueBytes() >= MAX_QUEUE_BYTES) return false;
      const evento = {
        ts: new Date().toISOString(),
        tipo,
        version,
        superficie: sanitizeSuperficie(datos.superficie),
        codigo: sanitizeCodigo(datos.codigo),
        detalle: sanitizeDetalle(datos.detalle),
      };
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(queuePath, `${JSON.stringify(evento)}\n`, "utf8");
      return true;
    } catch {
      return false;
    }
  }

  function leerCola() {
    try {
      const text = fs.readFileSync(queuePath, "utf8");
      const out = [];
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && TIPOS.has(parsed.tipo)) out.push(parsed);
        } catch { /* línea corrupta: fuera */ }
      }
      return out;
    } catch {
      return [];
    }
  }

  function guardarCola(eventos) {
    try {
      if (!eventos.length) {
        fs.rmSync(queuePath, { force: true });
        return;
      }
      const text = eventos.map((e) => JSON.stringify(e)).join("\n") + "\n";
      fs.writeFileSync(queuePath, text, "utf8");
    } catch { /* ignore */ }
  }

  // Vacía la cola contra el servidor. Devuelve cuántos
  // eventos salieron. Ante cualquier fallo conserva la cola
  // para el próximo arranque. Nunca lanza.
  async function flush() {
    try {
      if (!getOptIn()) return { sent: 0, reason: "opt-in apagado" };
      if (!cloud.configured || !cloud.url || !cloud.anonKey) return { sent: 0, reason: "nube no configurada" };
      if (!fetchImpl) return { sent: 0, reason: "sin fetch" };
      const cola = leerCola();
      if (!cola.length) return { sent: 0, reason: "cola vacia" };
      const lote = cola.slice(0, MAX_POR_ENVIO);
      const filas = lote.map((e) => ({
        tipo: e.tipo,
        version: String(e.version || version || ""),
        superficie: sanitizeSuperficie(e.superficie),
        codigo: sanitizeCodigo(e.codigo),
        detalle: sanitizeDetalle(e.detalle),
        cliente_ts: e.ts || new Date().toISOString(),
      }));
      const res = await fetchImpl(`${String(cloud.url).replace(/\/+$/, "")}/rest/v1/field_events`, {
        method: "POST",
        headers: {
          apikey: cloud.anonKey,
          Authorization: `Bearer ${cloud.anonKey}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify(filas),
      });
      if (!res || !res.ok) return { sent: 0, reason: `servidor ${res ? res.status : "sin respuesta"}` };
      guardarCola(cola.slice(lote.length));
      return { sent: lote.length, reason: "ok" };
    } catch {
      return { sent: 0, reason: "red" };
    }
  }

  // [FASE 4] Actividad semanal anónima: UNA señal por semana
  // ISO y por instalación — «esta instalación estuvo activa
  // esta semana» — sin cuenta, sin identificador y sin
  // contenido: solo el año y el número de semana, para que el
  // panel de campo pueda contar instalaciones activas por
  // semana (el criterio de la Fase 4). Viaja bajo el MISMO
  // opt-in que los fallos: sin opt-in no se registra nada.
  // La deduplicación vive en la preferencia del módulo
  // (ultimaActividad: "AAAA-Wss") y sobrevive a reinicios.
  function semanaIso(fecha) {
    const d = new Date(Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()));
    const dia = d.getUTCDay() || 7; // lunes=1 … domingo=7
    d.setUTCDate(d.getUTCDate() + 4 - dia); // jueves de esta semana
    const anio = d.getUTCFullYear();
    const inicioAnio = new Date(Date.UTC(anio, 0, 1));
    const semana = Math.ceil(((d - inicioAnio) / 86_400_000 + 1) / 7);
    return { anio, semana };
  }

  function registrarActividadSemanal(ahora = new Date()) {
    try {
      if (!getOptIn()) return false;
      const { anio, semana } = semanaIso(ahora);
      const marca = `${anio}-W${String(semana).padStart(2, "0")}`;
      if (leerPrefs().ultimaActividad === marca) return false;
      const ok = report("actividad_semanal", { superficie: "main", codigo: "uso", detalle: { anio, semana } });
      if (!ok) return false;
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(prefsPath, JSON.stringify({ ...leerPrefs(), ultimaActividad: marca }), "utf8");
      } catch { /* si no se pudo guardar la marca, la semana que viene se reintenta */ }
      return true;
    } catch {
      return false;
    }
  }

  return { getOptIn, setOptIn, report, flush, leerCola, registrarActividadSemanal, queuePath, prefsPath };
}

// Singleton perezoso para main, mismo patrón que el Punto 1.
let singleton = null;
function getFieldReporter(options) {
  if (!singleton) singleton = createFieldReporter(options);
  return singleton;
}

module.exports = {
  createFieldReporter,
  getFieldReporter,
  sanitizeCodigo,
  sanitizeSuperficie,
  sanitizeDetalle,
  TIPOS,
  QUEUE_NAME,
  PREFS_NAME,
  MAX_QUEUE_BYTES,
};
