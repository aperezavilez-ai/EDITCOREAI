"use strict";

// Bateria del RESCATE de JSON del panel CineditCore: evalua
// la funcion EXACTA que viaja en renderer.js (entre las
// marcas RESCATE-JSON), no una copia. El fallo en vivo del
// 2026-12-02: el modelo devolvio la biblia truncada y el
// parseo estricto lo tiro todo.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const renderer = fs.readFileSync(path.join(__dirname, "..", "renderer.js"), "utf8");
const ini = renderer.indexOf("[RESCATE-JSON-INICIO]");
const fin = renderer.indexOf("[RESCATE-JSON-FIN]");
assert.ok(ini >= 0 && fin > ini, "renderer.js debe traer la funcion de rescate marcada");
const fuente = renderer.slice(ini, fin).replace("[RESCATE-JSON-INICIO]", "").replace("[RESCATE-JSON-FIN]", "");
const estudioRescatarJson = new Function(`${fuente}\n; return estudioRescatarJson;`)();

const COMPLETO = JSON.stringify({
  biblia: [
    { nombre: "Ana", descripcion: "Protagonista", bloque: "Ana block" },
    { nombre: "Beto", descripcion: "Hermano", bloque: "Beto block" },
    { nombre: "Cora", descripcion: "Madre", bloque: "Cora block" },
  ],
  locaciones: [{ nombre: "Casa", descripcion: "La casa", bloque: "House block" }],
});

test("R-1: JSON completo con prosa alrededor se lee tal cual", () => {
  const r = estudioRescatarJson(`Claro, aqui esta:\n${COMPLETO}\nEso es todo.`);
  assert.equal(r.biblia.length, 3);
  assert.equal(r.locaciones.length, 1);
});

test("R-2: truncado a la mitad del tercer personaje recupera los dos completos", () => {
  const corte = COMPLETO.indexOf('"Cora"') + 12;
  const r = estudioRescatarJson(COMPLETO.slice(0, corte));
  assert.ok(r, "debe rescatar algo");
  assert.equal(r.biblia.length, 2);
  assert.equal(r.biblia[1].nombre, "Beto");
});

test("R-3: truncado dentro de una cadena del segundo personaje recupera el primero", () => {
  const corte = COMPLETO.indexOf("Hermano") + 3;
  const r = estudioRescatarJson(COMPLETO.slice(0, corte));
  assert.ok(r, "debe rescatar algo");
  assert.equal(r.biblia.length, 1);
  assert.equal(r.biblia[0].nombre, "Ana");
});

test("R-4: sin ningun objeto completo no se inventa nada (null)", () => {
  assert.equal(estudioRescatarJson("El modelo respondio solo prosa, sin JSON."), null);
  const corte = COMPLETO.indexOf('"Ana"') + 4;
  assert.equal(estudioRescatarJson(COMPLETO.slice(0, corte)), null);
});

test("R-5: truncado justo tras cerrar el arreglo de la biblia conserva biblia y pierde el resto", () => {
  const corte = COMPLETO.indexOf('"locaciones"') - 2;
  const r = estudioRescatarJson(COMPLETO.slice(0, corte));
  assert.ok(r, "debe rescatar la biblia");
  assert.equal(r.biblia.length, 3);
});
