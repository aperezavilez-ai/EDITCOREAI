"use strict";

// [CORRECCIÓN INVESTIGA — 2026-12-01] Una petición de investigación
// («investiga que se dice de…») caía en el carril CONVERSACION — sin
// herramientas — porque «investiga» no estaba entre los verbos de
// trabajo del clasificador. Con la skill last30days activa en el
// prompt pero sin herramientas para ejecutarla, el agente respondía
// de memoria (visto en vivo dos veces). El verbo entra en
// RE_ORDEN_INICIO y RE_PEDIDO_AMABLE de despacho.js; esta batería
// fija el carril de las peticiones reales y el blindaje de las
// preguntas que NO deben volverse orden.

const test = require("node:test");
const assert = require("node:assert/strict");
const { decidirTurno } = require("../runtime/tools/nuevo/despacho");

function carril(texto, contexto) {
  return decidirTurno(texto, contexto || {}).carril;
}

test("D-1: la peticion real en espanol es ORDEN con herramientas", () => {
  const d = decidirTurno("investiga que se dice de los agentes de IA para programar en los ultimos 30 dias", {});
  assert.equal(d.carril, "ORDEN");
  assert.equal(d.herramientas, "completa");
});

test("D-2: la peticion real con el tema en ingles es ORDEN", () => {
  const d = decidirTurno("investiga que se dice de AI coding agents en los ultimos 30 dias", {});
  assert.equal(d.carril, "ORDEN");
  assert.equal(d.herramientas, "completa");
});

test("D-3: «quiero que investigues…» es ORDEN (pedido amable)", () => {
  assert.equal(carril("quiero que investigues el mercado de paneles solares"), "ORDEN");
});

test("D-4: «¿puedes investigar…?» es ORDEN (pregunta con orden)", () => {
  assert.equal(carril("¿puedes investigar que se dice de mi producto?"), "ORDEN");
});

test("D-5: blindaje — preguntar que significa investigar sigue CONVERSACION", () => {
  assert.equal(carril("¿qué significa investigar?"), "CONVERSACION");
});

test("D-6: blindaje — la pregunta meta sobre la investigacion sigue CONVERSACION", () => {
  assert.equal(carril("¿realizaste la investigación o leíste una ajena?"), "CONVERSACION");
});

test("D-7: blindaje — pregunta general y agradecimiento siguen CONVERSACION", () => {
  assert.equal(carril("¿cuál es la capital de Francia?"), "CONVERSACION");
  assert.equal(carril("gracias, buen trabajo"), "CONVERSACION");
});

test("D-8: blindaje — las ordenes de siempre no cambian de carril", () => {
  assert.equal(carril("corrige el error en main.js"), "ORDEN");
  assert.equal(carril("¿puedes corregir el error en main.js?"), "ORDEN");
  // Regla reconciliada de Luis: pregunta con orden de accion = ORDEN.
  assert.equal(carril("¿de qué forma se puede implementar esto?"), "ORDEN");
});
