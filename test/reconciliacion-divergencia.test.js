"use strict";

// [RECONCILIACIÓN DIVERGENCIA — 2026-11-30] Batería de los tres cambios
// sin guardar encontrados en la copia de Luis:
//  (V/W) el validador de sintaxis no debe mentir con archivos ESM, y
//        write_file mantiene su contrato: escribe y ADVIERTE (auto-heal),
//        no bloquea.
//  (D)   despacho: una pregunta que trae una orden dentro va al carril
//        ORDEN (motivo pregunta_con_orden_de_accion); la pregunta pura
//        sigue en CONVERSACION.
//  (T)   transactional: looksIncomplete estricto detecta truncados sin
//        marcar archivos válidos con llaves balanceadas en textos.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { validateSyntax } = require("../runtime/syntax-validator");
const { execute } = require("../runtime/tools/tools");
const { decidirTurno } = require("../runtime/tools/nuevo/despacho");
const { looksIncomplete } = require("../runtime/transactional-engine");

test("V-1: un .js ESM valido no es error de sintaxis", () => {
  const r = validateSyntax("api.js", 'import fs from "node:fs";\nexport const key = process.env.VITE_API_KEY;\n');
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("V-2: un .mjs ESM valido no es error de sintaxis", () => {
  const r = validateSyntax("mod.mjs", "export function suma(a, b) { return a + b; }\n");
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("V-3: un .js roto de verdad sigue marcando error", () => {
  const r = validateSyntax("bad.js", "const x = ;\n");
  assert.equal(r.ok, false);
});

test("V-4: un ESM roto tambien marca error (no todo pasa)", () => {
  const r = validateSyntax("bad-esm.js", "export const x = ;\n");
  assert.equal(r.ok, false);
});

test("V-5: un .js CommonJS valido sigue pasando", () => {
  const r = validateSyntax("ok.js", "const x = 1;\nmodule.exports = { x };\n");
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("W-1: write_file escribe un ESM valido sin advertencia falsa", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-rec-"));
  try {
    const r = await execute("write_file", { path: "api.js", content: 'import fs from "node:fs";\nexport const key = process.env.VITE_API_KEY;\n' }, tmp, { allowWrite: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.syntaxWarning, undefined, JSON.stringify(r));
    assert.equal(fs.existsSync(path.join(tmp, "api.js")), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("W-2: write_file escribe un JS roto y ADVIERTE (contrato auto-heal, no bloqueo)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-rec-"));
  try {
    const r = await execute("write_file", { path: "bad.js", content: "const x = ;\n" }, tmp, { allowWrite: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(r.syntaxWarning, "debe traer syntaxWarning");
    assert.equal(fs.existsSync(path.join(tmp, "bad.js")), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("D-1: pregunta con orden dentro va a ORDEN por la regla nueva", () => {
  const d = decidirTurno("¿de qué forma se puede implementar esto?", {});
  assert.equal(d.carril, "ORDEN", JSON.stringify(d));
  assert.equal(d.motivo, "pregunta_con_orden_de_accion");
});

test("D-1b: el pedido directo en pregunta tambien va a ORDEN (regla anterior)", () => {
  const d = decidirTurno("¿puedes corregir el error en main.js?", {});
  assert.equal(d.carril, "ORDEN", JSON.stringify(d));
});

test("D-2: la pregunta pura sigue en CONVERSACION", () => {
  const d = decidirTurno("¿cuál es la capital de Francia?", {});
  assert.equal(d.carril, "CONVERSACION", JSON.stringify(d));
  assert.equal(d.motivo, "pregunta");
});

test("D-3: la orden con typo (contruir) tambien se detecta en pregunta", () => {
  const d = decidirTurno("¿puedes contruir la función de login?", {});
  assert.equal(d.carril, "ORDEN", JSON.stringify(d));
});

test("D-4: la orden directa sin pregunta sigue en ORDEN", () => {
  const d = decidirTurno("corrige el error en main.js", {});
  assert.equal(d.carril, "ORDEN", JSON.stringify(d));
});

test("T-1: archivo completo y balanceado no es incompleto", () => {
  assert.equal(looksIncomplete("function suma(a, b) {\n  return a + b;\n}\nmodule.exports = { suma };\n"), false);
});

test("T-2: truncado que termina en operador es incompleto", () => {
  assert.equal(looksIncomplete("const a = 1;\nconst b = a +\n"), true);
});

test("T-3: final con palabra clave colgada es incompleto", () => {
  assert.equal(looksIncomplete("const a = 1;\nexport function procesar"), true);
});

test("T-4: llaves balanceadas dentro de textos no marcan incompleto", () => {
  assert.equal(looksIncomplete('const OPEN = "{";\nconst CLOSE = "}";\nmodule.exports = { OPEN, CLOSE };\n'), false);
});

test("T-5: dos llaves sin cerrar marcan incompleto (tolerancia +1 conservada)", () => {
  assert.equal(looksIncomplete("function f() {\n  if (x) {\n    return 1;\n"), true);
});

test("T-6: un solo bloque abierto NO es truncamiento (archivo en construccion)", () => {
  assert.equal(looksIncomplete("model User {\n  id String @id\n"), false);
});
