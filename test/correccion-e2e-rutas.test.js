"use strict";

// [CORRECCIÓN E2E — 2026-12-01] El autodiagnóstico run_e2e_pipeline
// tronaba con ENOENT: su lista de archivos críticos y dos de sus
// pasos leían editcore-chat-kernel/tools.js y orchestrator.js, que
// dejaron de existir con la unificación del kernel. La corrección
// apunta a los sucesores reales; esta batería vigila que ninguna
// ruta muerta vuelva y que el pipeline complete.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const REPORT = path.join(ROOT, "runtime", "e2e-pipeline-report.js");

test("E-1: todo archivo critico del pipeline existe en el arbol", () => {
  const src = fs.readFileSync(REPORT, "utf8");
  const bloque = src.match(/const criticalFiles = \[([\s\S]*?)\];/);
  assert.ok(bloque, "no se encontro la lista criticalFiles");
  const files = [...bloque[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.length >= 10, "la lista de criticos es sospechosamente corta");
  for (const rel of files) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `archivo critico inexistente: ${rel}`);
  }
});

test("E-2: el pipeline ya no lee la carpeta muerta editcore-chat-kernel", () => {
  const src = fs.readFileSync(REPORT, "utf8");
  assert.ok(!src.includes('path.join(repo, "editcore-chat-kernel"'), "sigue una lectura a la carpeta muerta");
  assert.ok(!src.includes('"editcore-chat-kernel/tools.js"'), "sigue el tools.js muerto en la lista");
  assert.ok(!src.includes('"editcore-chat-kernel/orchestrator.js"'), "sigue el orchestrator.js muerto en la lista");
});

test("E-3: el pipeline completa sin ENOENT y sus pasos reparados pasan", async () => {
  const { runEditcoreE2ePipeline } = require("../runtime/e2e-pipeline-report.js");
  const r = await runEditcoreE2ePipeline("", { writeReport: false });
  assert.ok(r && Array.isArray(r.steps), "el pipeline no devolvio pasos");
  const p13 = r.steps.find((s) => /wiring de im/i.test(s.name || ""));
  const p18 = r.steps.find((s) => /DEFINITIONS/i.test(s.name || ""));
  assert.ok(p13, "falta el paso 13 (wiring de imagenes)");
  assert.ok(p18, "falta el paso 18 (DEFINITIONS)");
  assert.equal(p13.status, "pass", `paso 13 en ${p13.status}: ${p13.detail || ""}`);
  assert.equal(p18.status, "pass", `paso 18 en ${p18.status}: ${p18.detail || ""}`);
});
