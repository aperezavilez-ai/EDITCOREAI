"use strict";

// [BATERIA DE SUPERFICIE DE LAS TARJETAS DEL CHAT, 2026-12-02]
// Las tarjetas del director viven en renderer.js (DOM) y no
// se pueden ejercitar en Node; como el resto de la
// superficie del estudio, se fijan con compuertas de
// codigo exacto: el selector del bloque cercado, los tres
// tipos, la respuesta por send(), el gancho unico en
// append() y las clases CSS. El juicio final es en vivo.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const renderer = fs.readFileSync(path.join(__dirname, "..", "renderer.js"), "utf8");
const styles = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const skill = fs.readFileSync(path.join(__dirname, "..", "brain-seed", "skills", "cineditcore-director", "SKILL.md"), "utf8");

test("TJ-1: el renderer hidrata los bloques ```tarjeta en tarjetas tocables", () => {
  assert.ok(renderer.includes('querySelectorAll("code.language-tarjeta")'));
  for (const fn of ["parseTarjetaChat", "construirTarjetaChat", "hidratarTarjetasEn", "asegurarObservadorTarjetas", "responderTarjetaChat"]) {
    assert.ok(renderer.includes(`function ${fn}`), `falta ${fn}`);
  }
  assert.ok(renderer.includes('new Set(["opciones", "especificaciones", "estilos"])'));
  assert.ok(renderer.includes("Subir mi referencia de estilo"));
  assert.ok(renderer.includes('"Continuar"') || renderer.includes('textContent = "Continuar"'));
});

test("TJ-2: la respuesta de la tarjeta viaja por send() y el gancho en append() es unico", () => {
  assert.ok(renderer.includes("send(texto);"));
  const ganchos = renderer.split("hidratarTarjetasEn(item)").length - 1;
  assert.equal(ganchos, 1, "el gancho de hidratacion en append() debe existir una sola vez");
  assert.ok(renderer.includes('if (role !== "user") hidratarTarjetasEn(item);'));
  assert.ok(renderer.includes("new MutationObserver("));
});

test("TJ-3: los estilos de las tarjetas existen", () => {
  for (const clase of [".chat-tarjeta {", ".chat-tarjeta-opcion", ".chat-tarjeta-opcion.elegida", ".chat-tarjeta-continuar", ".chat-tarjeta.respondida", ".chat-tarjeta-grupo", ".chat-tarjeta-clave"]) {
    assert.ok(styles.includes(clase), `falta ${clase}`);
  }
});

test("TJ-4: la skill del director documenta el formato de tarjeta", () => {
  assert.ok(skill.includes("```tarjeta"));
  assert.ok(skill.includes('"tipo":"opciones"'));
  assert.ok(skill.includes('"tipo":"especificaciones"'));
  assert.ok(skill.includes('"tipo":"estilos"'));
  assert.ok(skill.includes("tipo `estilo`"));
});
