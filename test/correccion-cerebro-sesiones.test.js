// Bateria de la CORRECCION CEREBRO-SESIONES (2026-12-01).
// Cada turno guarda su respuesta completa en el Cerebro del
// proyecto como entrada de tipo «session», y la inyeccion
// automatica de memoria (construirMemoria) la recuperaba en
// turnos posteriores del mismo proyecto con un umbral vectorial
// de 0.15: el expediente de una investigacion aparecio verbatim
// en turnos de analisis sin relacion. La correccion: la
// inyeccion automatica excluye las entradas de sesion; el
// conocimiento del proyecto (decisiones, arquitectura) sigue
// llegando, y las sesiones quedan para brain_search deliberado.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { construirMemoria } = require("../runtime/tools/index");

function proyectoTemporal() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cerebro-sesiones-"));
}

const HIT_SESION = { type: "session", title: "Turno del agente", content: "EXPEDIENTE-VIEJO: Fuentes consultadas: Reddit bloqueado, Hacker News 15 stories" };
const HIT_DECISION = { type: "decision", title: "Stack", content: "DECISION-VIGENTE: el proyecto usa Supabase para auth" };

test("B-1: la inyeccion automatica excluye la sesion y conserva el conocimiento", async () => {
  const tmp = proyectoTemporal();
  const helpers = { brainSearch: async () => [HIT_SESION, HIT_DECISION] };
  const bloque = await construirMemoria({ projectRoot: tmp, message: "continua" }, helpers);
  assert.ok(!bloque.includes("EXPEDIENTE-VIEJO"), "la prosa de la sesion vieja se inyecto en un turno ajeno");
  assert.ok(bloque.includes("DECISION-VIGENTE"), "el conocimiento del proyecto dejo de inyectarse");
});

test("B-2: la forma por secciones (memory/knowledge) tambien filtra sesiones", async () => {
  const tmp = proyectoTemporal();
  const helpers = { brainSearch: async () => ({ memory: [HIT_SESION], knowledge: [HIT_DECISION] }) };
  const bloque = await construirMemoria({ projectRoot: tmp, message: "procede" }, helpers);
  assert.ok(!bloque.includes("EXPEDIENTE-VIEJO"), "la sesion se inyecto por la via de secciones");
  assert.ok(bloque.includes("DECISION-VIGENTE"), "el conocimiento no llego por la via de secciones");
});

test("B-3: si todos los hits son sesiones, no se inyecta bloque del Cerebro", async () => {
  const tmp = proyectoTemporal();
  const helpers = { brainSearch: async () => [HIT_SESION] };
  const bloque = await construirMemoria({ projectRoot: tmp, message: "analiza el proyecto" }, helpers);
  assert.ok(!bloque.includes("Cerebro Semántico"), "se inyecto un bloque del Cerebro hecho solo de sesiones");
  assert.ok(!bloque.includes("EXPEDIENTE-VIEJO"));
});
