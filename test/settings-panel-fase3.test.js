"use strict";

// FASE 3 · Panel de configuración (defecto juzgado en vivo por
// Luis sobre la v5.6.0, 2026-12-16):
//  1) La lista PROYECTOS del panel se llenaba con TODOS los
//     proyectos sin tope ni desplazamiento propio y aplastaba
//     las CATEGORÍAS en ambos paneles. Debe ser DESPLEGABLE
//     (nace cerrada) y, abierta, desplazarse dentro de su caja
//     con altura máxima.
//  2) applyI18nLanguage() etiquetaba las tarjetas del panel
//     General POR POSICIÓN (groupCards[0..2]): al entrar la
//     tarjeta de reportes de la v5.6.0, la pasada de idioma la
//     rebautizó «Indexación Continua» y a la de indexación la
//     llamó «Permisos del Agente» — el interruptor de reportes
//     quedó disfrazado e imposible de encontrar. Las tarjetas
//     se etiquetan por su control, nunca por posición.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "styles.css"), "utf8");
const chatHome = fs.readFileSync(path.join(ROOT, "chat-home.js"), "utf8");

test("PROYECTOS es un encabezado desplegable y la lista nace cerrada", () => {
  assert.match(html, /id="settingsProjectsToggle"[^>]*aria-expanded="false"/);
  assert.match(html, /id="settingsProjectsToggle"[^>]*aria-controls="settingsProjectsList"/);
  assert.match(html, /class="ec-settings-projects-box" id="settingsProjectsList" hidden/);
});

test("la caja de proyectos tiene tope de altura y desplazamiento propio", () => {
  const bloque = css.match(/\.ec-settings-projects-box\s*\{[^}]*\}/);
  assert.ok(bloque, "debe existir la regla de la caja de proyectos");
  assert.match(bloque[0], /max-height:\s*168px/);
  assert.match(bloque[0], /overflow-y:\s*auto/);
  assert.match(css, /\.ec-settings-projects-box\[hidden\]\s*\{\s*display:\s*none/);
});

test("la lista de categorías puede encogerse sin desaparecer (min-height 0)", () => {
  const bloque = css.match(/\.ec-settings-nav-list\s*\{[^}]*\}/);
  assert.ok(bloque);
  assert.match(bloque[0], /min-height:\s*0/);
  assert.match(bloque[0], /overflow-y:\s*auto/);
});

test("el desplegable se abre y se cierra desde su encabezado", () => {
  assert.match(chatHome, /\$\("settingsProjectsToggle"\)/);
  assert.match(chatHome, /projList\.hidden = !open/);
  assert.match(chatHome, /setAttribute\("aria-expanded"/);
});

test("al abrir el panel, PROYECTOS vuelve a nacer cerrado", () => {
  const abrir = chatHome.match(/function openSettings[\s\S]*?\n  \}/);
  assert.ok(abrir, "openSettings debe existir");
  assert.match(abrir[0], /projListOnOpen\.hidden = true/);
});

test("la pasada de idioma etiqueta las tarjetas por su control, nunca por posición", () => {
  assert.ok(!/groupCards\[\d\]/.test(chatHome), "no debe quedar etiquetado posicional groupCards[n]");
  assert.match(chatHome, /cardOf\("#settingsLangSelect"\)/);
  assert.match(chatHome, /cardOf\("#settingsDeepIndexToggle"\)/);
  assert.match(chatHome, /\$\("chatHomeSettingsPerms"\)/);
});

test("la etiqueta PROYECTOS del desplegable también se traduce por identidad", () => {
  assert.match(chatHome, /#settingsProjectsToggle \.ec-proj-heading-label/);
});
