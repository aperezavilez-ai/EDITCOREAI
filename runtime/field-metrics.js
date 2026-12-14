"use strict";

// ============================================================
// [FASE 3 · PUNTO 1 — MEDICIÓN DE CAMPO, 2026-12-14]
// Métricas locales de campo: arranque, memoria en reposo y
// latencia de primer token por turno. Se escriben en disco
// (userData/field-metrics.jsonl, append-only con rotación
// simple) para poder juzgar la app con datos de uso real y no
// con impresiones. SIN red y SIN reporte a ningún servidor:
// el reporte es el Punto 2 de la Fase 3 y no vive aquí.
//
// Regla de oro (la misma de logStartup y del medidor admin):
// MEDIR JAMÁS TUMBA LA APP. Toda escritura va envuelta en
// try/catch total; si el disco falla, la métrica se pierde y
// la app sigue como si nada.
//
// Presupuestos: constantes iniciales DECLARADAS, no medidas
// todavía — su origen está en cada comentario. El Punto 1
// mide; recalibrar los números con datos de campo es trabajo
// posterior, con las cifras reales delante.
// ============================================================

const fs = require("node:fs");
const path = require("node:path");

const FILE_NAME = "field-metrics.jsonl";
const ROTATED_NAME = "field-metrics.jsonl.1";
// Tope del archivo vivo: ~1 MB. A ~120 bytes por registro son
// miles de eventos (cientos de arranques y turnos) antes de
// rotar; suficiente para diagnosticar sin crecer sin límite.
const DEFAULT_MAX_BYTES = 1_000_000;

// [PRESUPUESTOS INICIALES — origen declarado]
// - Arranque ≤ 8 s: en la ronda 1 de la prueba del extraño
//   (2026-12-14) el primer arranque en frío se quedó ~2 min en
//   blanco; una app de escritorio de este tamaño muestra su
//   ventana en 2-5 s en el hardware objetivo. 8 s es el techo
//   generoso que aún caza esa clase de regresión.
// - Memoria en reposo (RSS del proceso main) ≤ 600 MB: un
//   main de Electron en reposo vive típicamente entre 150 y
//   350 MB; 600 MB deja margen amplio y caza fugas reales.
// - Primer token ≤ 15 s: por encima de ~15 s sin una sola
//   palabra del modelo, el usuario vive el turno como un
//   cuelgue (la cadena del Director osciló 25-114 s por
//   respuesta COMPLETA el 2026-12-14; el primer token llega
//   mucho antes). Techo inicial a recalibrar con campo.
const PRESUPUESTOS = Object.freeze({
  arranque: { campo: "ms", max: 8_000 },
  memoria_reposo: { campo: "rssMb", max: 600 },
  primer_token: { campo: "ms", max: 15_000 },
});

function createFieldMetrics(options = {}) {
  const dir = String(options.dir || "");
  const version = String(options.version || "");
  const maxBytes = Number(options.maxBytes) > 0 ? Number(options.maxBytes) : DEFAULT_MAX_BYTES;
  const filePath = dir ? path.join(dir, FILE_NAME) : "";
  const rotatedPath = dir ? path.join(dir, ROTATED_NAME) : "";

  function rotateIfNeeded(nextBytes) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.size + nextBytes <= maxBytes) return;
      try { fs.unlinkSync(rotatedPath); } catch { /* no había respaldo */ }
      fs.renameSync(filePath, rotatedPath);
    } catch { /* si no se puede rotar, se intenta anexar igual */ }
  }

  // Anexa un registro {tipo, ts, version, ...valores}.
  // Devuelve true si quedó escrito; false si se perdió.
  // NUNCA lanza: medir no puede romper al llamador.
  function record(tipo, valores = {}) {
    try {
      if (!filePath) return false;
      const registro = {
        tipo: String(tipo || ""),
        ts: new Date().toISOString(),
        version,
        ...(valores && typeof valores === "object" ? valores : {}),
      };
      const line = `${JSON.stringify(registro)}\n`;
      fs.mkdirSync(dir, { recursive: true });
      rotateIfNeeded(Buffer.byteLength(line, "utf8"));
      fs.appendFileSync(filePath, line, "utf8");
      return true;
    } catch {
      return false;
    }
  }

  // Lee los registros del archivo vivo (y solo de él), en
  // orden de escritura. Líneas corruptas se saltan.
  function leerRegistros() {
    try {
      if (!filePath || !fs.existsSync(filePath)) return [];
      const out = [];
      for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try { out.push(JSON.parse(trimmed)); } catch { /* línea corrupta: fuera */ }
      }
      return out;
    } catch {
      return [];
    }
  }

  return { record, leerRegistros, filePath, maxBytes, PRESUPUESTOS };
}

// Evalúa los presupuestos contra una lista de registros: por
// cada tipo con presupuesto manda el registro MÁS RECIENTE
// (el estado actual de campo, no el peor histórico). Devuelve
// las violaciones [{tipo, campo, valor, max}].
function evaluarPresupuestos(registros = []) {
  const lista = Array.isArray(registros) ? registros : [];
  const violaciones = [];
  for (const [tipo, presupuesto] of Object.entries(PRESUPUESTOS)) {
    let ultimo = null;
    for (const registro of lista) {
      if (registro && registro.tipo === tipo) ultimo = registro;
    }
    if (!ultimo) continue;
    const valor = Number(ultimo[presupuesto.campo]);
    if (Number.isFinite(valor) && valor > presupuesto.max) {
      violaciones.push({ tipo, campo: presupuesto.campo, valor, max: presupuesto.max });
    }
  }
  return violaciones;
}

// Singleton perezoso para main: se crea con el userData real
// la primera vez que alguien mide. En pruebas se usa la
// fábrica directamente con un directorio temporal.
let singleton = null;
function getFieldMetrics(dir, version) {
  if (!singleton) singleton = createFieldMetrics({ dir, version });
  return singleton;
}

module.exports = {
  createFieldMetrics,
  evaluarPresupuestos,
  getFieldMetrics,
  PRESUPUESTOS,
  FILE_NAME,
  DEFAULT_MAX_BYTES,
};
