"use strict";

// [CORRECCIÓN SEGURIDAD 5 — 2026-11-30] El repo no tenía CI. Esta
// batería fija el contrato del workflow: existe, corre en push y PR,
// verifica la sintaxis de los archivos de superficie, corre solo
// baterías que existen — y NO corre la suite completa (tiene fallos
// ambientales en Linux; un CI nacido en rojo no protege nada).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const CI_PATH = path.join(ROOT, ".github", "workflows", "ci.yml");

function leerCI() {
  assert.ok(fs.existsSync(CI_PATH), "falta .github/workflows/ci.yml");
  return fs.readFileSync(CI_PATH, "utf8");
}

test("CI-1: el workflow existe y se dispara en push y pull_request", () => {
  const ci = leerCI();
  assert.match(ci, /^\s*push:/m);
  assert.match(ci, /^\s*pull_request:/m);
});

test("CI-2: el workflow verifica la sintaxis de los archivos de superficie", () => {
  const ci = leerCI();
  for (const f of ["main.js", "renderer.js", "preload.js", "chat-home.js"]) {
    assert.ok(ci.includes(`node --check ${f}`), `el CI no verifica ${f}`);
  }
});

test("CI-3: toda bateria que el CI corre existe en test/", () => {
  const ci = leerCI();
  const refs = [...ci.matchAll(/test\/[a-z0-9-]+\.test\.js/gi)].map((m) => m[0]);
  assert.ok(refs.length >= 5, "el CI corre muy pocas baterias");
  for (const rel of new Set(refs)) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `el CI referencia una bateria inexistente: ${rel}`);
  }
});

test("CI-4: el CI no corre la suite completa (nace acotado y verde)", () => {
  const ci = leerCI();
  assert.ok(!/npm\s+test/.test(ci), "el CI corre npm test: suite completa con fallos ambientales");
  assert.ok(!/node --test\s*\n/.test(ci) || /test\/[a-z0-9-]+\.test\.js/.test(ci), "node --test sin lista de archivos");
});
