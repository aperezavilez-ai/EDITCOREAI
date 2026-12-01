"use strict";

// [INTEGRACIÓN LAST30DAYS — 2026-12-01] Skill nativa de investigación
// de los últimos 30 días: el motor Python de mvanhorn/last30days-skill
// (MIT) vendorizado en la propia skill; el agente lo invoca por
// comando y sintetiza SOLO desde su expediente de evidencia.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const SKILL_DIR = path.join(ROOT, "brain-seed", "skills", "last30days");
const engine = require("../runtime/skills-engine.js");

test("L-1: la skill last30days aparece en el catalogo de skills del Cerebro", () => {
  const all = engine.listAllSkills({ projectRoot: ROOT, userDataPath: "" });
  const found = all.find((s) => s.name === "last30days");
  assert.ok(found, "la skill last30days no se cargo");
  assert.match(found.description || "", /30 dias|30 días/);
});

test("L-2: una peticion de investigacion en espanol activa la skill", () => {
  const all = engine.listAllSkills({ projectRoot: ROOT, userDataPath: "" });
  const matched = engine.matchSkillsForPrompt("investiga que se dice de mi competencia en los ultimos 30 dias", all);
  assert.ok(matched.some((s) => s.name === "last30days"), "la skill no se activo con la peticion");
});

test("L-3: el cuerpo de la skill cabe en el tope de carga completa (8000)", () => {
  const all = engine.listAllSkills({ projectRoot: ROOT, userDataPath: "" });
  const found = all.find((s) => s.name === "last30days");
  const body = engine.loadSkillBody ? engine.loadSkillBody(found) : fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
  assert.ok(body.length <= 8000, `el cuerpo mide ${body.length} caracteres: se recortaria al cargarlo`);
  assert.ok(body.length > 1500, "el cuerpo es sospechosamente corto");
});

test("L-4: el motor vendorizado existe y su preflight responde bien", () => {
  const motor = path.join(SKILL_DIR, "scripts", "last30days.py");
  assert.ok(fs.existsSync(motor), "falta el motor vendorizado");
  let r = spawnSync("python3", [motor, "--preflight"], { encoding: "utf8", timeout: 60000 });
  if (r.error || r.status !== 0) r = spawnSync("python", [motor, "--preflight"], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, `el preflight del motor fallo: ${r.stderr || r.error}`);
  assert.match(r.stdout || "", /Ready to research/);
});

test("L-5: la skill ordena el contrato correcto (herramienta, expediente, no inventar)", () => {
  const raw = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
  assert.match(raw, /investigar_ultimos_30_dias/);
  assert.match(raw, /SOLO con lo que el expediente trae/);
  assert.match(raw, /nunca simules la investigacion/);
  // El contrato de ejecucion (motor, banderas, preflight) vive en la
  // herramienta registrada, no en comandos que el modelo compone.
  const tool = fs.readFileSync(path.join(ROOT, "runtime", "last30days-tool.js"), "utf8");
  assert.match(tool, /last30days\.py/);
  assert.match(tool, /--emit/);
  assert.match(tool, /--no-browser-cookies/);
  assert.match(tool, /--preflight/);
});

test("L-6: la peticion de investigacion cae en un carril CON herramientas", () => {
  // [CORRECCIÓN INVESTIGA — 2026-12-01] Sin esto, la skill se activa
  // en el prompt pero el carril CONVERSACION viaja sin herramientas
  // y el agente no puede ejecutar el motor: responde de memoria.
  const { decidirTurno } = require("../runtime/tools/nuevo/despacho.js");
  for (const p of [
    "investiga que se dice de los agentes de IA para programar en los ultimos 30 dias",
    "investiga que se dice de AI coding agents en los ultimos 30 dias",
  ]) {
    const d = decidirTurno(p, {});
    assert.equal(d.carril, "ORDEN", `«${p.slice(0, 40)}…» cayo en ${d.carril}`);
    assert.equal(d.herramientas, "completa");
  }
});
