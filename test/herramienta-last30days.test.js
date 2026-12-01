"use strict";

// [HERRAMIENTA LAST30DAYS — 2026-12-01] La ejecución del motor de
// investigación deja de ser un procedimiento voluntario de la skill
// (el modelo componía un comando de shell; en vivo lo omitió 3 de 4
// veces y respondió de memoria) y pasa a una herramienta registrada
// que corre el motor por código y devuelve el expediente.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

test("T-1: la herramienta esta registrada y despachada", () => {
  const reg = fs.readFileSync(path.join(ROOT, "runtime", "register-agent-capability-tools.js"), "utf8");
  assert.match(reg, /name: "investigar_ultimos_30_dias"/);
  assert.match(reg, /last30days-tool/);
  const tools = fs.readFileSync(path.join(ROOT, "runtime", "tools", "tools.js"), "utf8");
  assert.match(tools, /case "investigar_ultimos_30_dias"/);
});

test("T-2: sin tema, la herramienta declara el error sin tronar", async () => {
  const { investigarUltimos30Dias } = require("../runtime/last30days-tool.js");
  const r = await investigarUltimos30Dias({});
  assert.equal(r.ok, false);
  assert.match(r.error, /tema/i);
});

test("T-3: la herramienta corre el motor real y devuelve expediente", { timeout: 360000 }, async () => {
  const { investigarUltimos30Dias } = require("../runtime/last30days-tool.js");
  const r = await investigarUltimos30Dias({ tema: "AI coding agents" });
  assert.equal(r.ok, true, r.error || "sin error declarado");
  assert.equal(r.tema, "AI coding agents");
  assert.ok(typeof r.expediente === "string" && r.expediente.length > 400, "expediente vacio o sospechosamente corto");
  assert.match(r.expediente, /last30days/i);
  assert.match(r.expediente, /Hacker News|Reddit|GitHub|Polymarket/);
});

test("T-4: la skill manda llamar a la herramienta, no a componer comandos", () => {
  const raw = fs.readFileSync(path.join(ROOT, "brain-seed", "skills", "last30days", "SKILL.md"), "utf8");
  assert.match(raw, /investigar_ultimos_30_dias/);
  assert.ok(!raw.includes("python brain-seed/skills/last30days/scripts/last30days.py"), "la skill aun instruye el comando de shell");
});

test("T-5: la definicion de la herramienta SI llega al modelo (lista de portadas)", () => {
  // La superficie de capacidades no alimenta el chat por si sola:
  // tools.js fusiona en DEFINITIONS solo los nombres de
  // CAPABILITY_PORTED_TOOLS. Sin el nombre ahi, la herramienta
  // despacha pero el modelo nunca la ve (fallo en vivo 2026-12-01).
  const tools = fs.readFileSync(path.join(ROOT, "runtime", "tools", "tools.js"), "utf8");
  const bloque = tools.match(/const CAPABILITY_PORTED_TOOLS = \[([\s\S]*?)\];/);
  assert.ok(bloque, "no se encontro CAPABILITY_PORTED_TOOLS");
  assert.ok(bloque[1].includes('"investigar_ultimos_30_dias"'), "la herramienta no esta en la lista de portadas");
});

test("T-6: la herramienta esta clasificada como escritura (compuerta)", () => {
  // classify.js es la fuente de clasificacion: sin el nombre en
  // WRITE_TOOLS, el set clasificado no cuadra con el servido y la
  // suite completa lo detecta (kernel-conectar-portadas, 2026-12-01).
  const classify = fs.readFileSync(path.join(ROOT, "runtime", "tools", "classify.js"), "utf8");
  const bloque = classify.match(/const WRITE_TOOLS = \[([\s\S]*?)\];/);
  assert.ok(bloque, "no se encontro WRITE_TOOLS");
  assert.ok(bloque[1].includes('"investigar_ultimos_30_dias"'), "la herramienta no esta clasificada en WRITE_TOOLS");
});
