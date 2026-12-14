"use strict";
// ============================================================
// FASE 3 · PUNTO 1 — MÉTRICAS DE CAMPO (batería)
// Fija el contrato de runtime/field-metrics.js:
//  - escribe registros JSONL en disco y los lee de vuelta
//    (tipo, ts, versión de la app y valores);
//  - la rotación respeta el tope de tamaño;
//  - evaluarPresupuestos detecta una violación sembrada, no
//    marca una medición dentro de presupuesto y manda el
//    registro más reciente de cada tipo;
//  - un fallo de escritura NUNCA lanza: medir jamás tumba
//    la app (record devuelve false y sigue).
// Y el enganche de primer token: readOpenAiStream (ai-core)
// avisa UNA sola vez al llegar el primer delta real (texto,
// razonamiento o llamada a herramienta), no antes.
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createFieldMetrics, evaluarPresupuestos, PRESUPUESTOS } = require("../runtime/field-metrics");
const { readOpenAiStream } = require("../runtime/ai-core");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "field-metrics-"));
}

test("escribe registros y los lee de vuelta con tipo, ts, version y valores", () => {
  const dir = tmpDir();
  const fm = createFieldMetrics({ dir, version: "5.4.9" });
  assert.equal(fm.record("arranque", { ms: 3200 }), true);
  assert.equal(fm.record("primer_token", { ms: 900, perfil: "modelo-x@endpoint.test" }), true);
  const registros = fm.leerRegistros();
  assert.equal(registros.length, 2);
  assert.equal(registros[0].tipo, "arranque");
  assert.equal(registros[0].ms, 3200);
  assert.equal(registros[0].version, "5.4.9");
  assert.ok(!Number.isNaN(Date.parse(registros[0].ts)), "ts ISO parseable");
  assert.equal(registros[1].tipo, "primer_token");
  assert.equal(registros[1].perfil, "modelo-x@endpoint.test");
});

test("la rotacion respeta el tope: el archivo vivo no crece sin limite y queda respaldo", () => {
  const dir = tmpDir();
  const fm = createFieldMetrics({ dir, version: "5.4.9", maxBytes: 400 });
  for (let i = 0; i < 30; i += 1) {
    assert.equal(fm.record("primer_token", { ms: 1000 + i, perfil: "m@h" }), true);
  }
  const vivo = fs.statSync(path.join(dir, "field-metrics.jsonl")).size;
  assert.ok(vivo <= 400 + 160, `archivo vivo (${vivo}) acotado por el tope + una linea`);
  assert.ok(fs.existsSync(path.join(dir, "field-metrics.jsonl.1")), "existe el respaldo rotado");
  const registros = fm.leerRegistros();
  assert.ok(registros.length >= 1 && registros.length < 30, "el vivo conserva solo la cola reciente");
  assert.equal(registros[registros.length - 1].ms, 1029, "el ultimo registro escrito es el ultimo leido");
});

test("evaluarPresupuestos detecta la violacion sembrada y no marca la que esta dentro", () => {
  const violaciones = evaluarPresupuestos([
    { tipo: "arranque", ms: PRESUPUESTOS.arranque.max + 1 },
    { tipo: "memoria_reposo", rssMb: PRESUPUESTOS.memoria_reposo.max - 50 },
    { tipo: "primer_token", ms: 1200 },
  ]);
  assert.equal(violaciones.length, 1);
  assert.equal(violaciones[0].tipo, "arranque");
  assert.equal(violaciones[0].valor, PRESUPUESTOS.arranque.max + 1);
  assert.equal(violaciones[0].max, PRESUPUESTOS.arranque.max);
});

test("evaluarPresupuestos manda el registro mas reciente de cada tipo", () => {
  const violaciones = evaluarPresupuestos([
    { tipo: "primer_token", ms: 999_999 },
    { tipo: "primer_token", ms: 800 },
  ]);
  assert.deepEqual(violaciones, [], "una violacion vieja ya superada no se reporta");
  assert.deepEqual(evaluarPresupuestos([]), []);
  assert.deepEqual(evaluarPresupuestos([{ tipo: "otro", ms: 1 }]), []);
});

test("un fallo de escritura nunca lanza: record devuelve false y la app sigue", () => {
  // Directorio imposible: la ruta es un ARCHIVO, mkdir/anexar fallan.
  const dir = tmpDir();
  const fileAsDir = path.join(dir, "soy-un-archivo");
  fs.writeFileSync(fileAsDir, "x");
  const fm = createFieldMetrics({ dir: path.join(fileAsDir, "sub"), version: "5.4.9" });
  assert.equal(fm.record("arranque", { ms: 1 }), false);
  assert.deepEqual(fm.leerRegistros(), []);
  // Sin directorio configurado tampoco lanza.
  const sinDir = createFieldMetrics({ dir: "", version: "5.4.9" });
  assert.equal(sinDir.record("arranque", { ms: 1 }), false);
});

function sseResponse(events) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(event));
      controller.close();
    },
  });
  return { body };
}

test("readOpenAiStream avisa el primer token una sola vez, al primer delta real", async () => {
  let avisos = 0;
  const response = sseResponse([
    "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\n",
    "data: {\"choices\":[{\"delta\":{\"content\":\"Ho\"}}]}\n\n",
    "data: {\"choices\":[{\"delta\":{\"content\":\"la\"}}]}\n\n",
    "data: [DONE]\n\n",
  ]);
  const result = await readOpenAiStream(response, null, null, null, () => { avisos += 1; });
  assert.equal(result.text, "Hola");
  assert.equal(avisos, 1, "un solo aviso aunque lleguen varios deltas");
});

test("readOpenAiStream avisa tambien cuando el primer delta es una llamada a herramienta", async () => {
  let avisos = 0;
  const response = sseResponse([
    "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"c1\",\"function\":{\"name\":\"leer\",\"arguments\":\"{}\"}}]}}]}\n\n",
    "data: [DONE]\n\n",
  ]);
  const result = await readOpenAiStream(response, null, null, null, () => { avisos += 1; });
  assert.equal(result.toolCalls.length, 1);
  assert.equal(avisos, 1);
});

test("readOpenAiStream sin callback de primer token se comporta como siempre", async () => {
  const response = sseResponse([
    "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n",
    "data: [DONE]\n\n",
  ]);
  const result = await readOpenAiStream(response, null, null, null);
  assert.equal(result.text, "ok");
});
