"use strict";

// [CORRECCIÓN SEGURIDAD 2 — 2026-11-30] app:apply-update abría cualquier
// URL que el renderer le pasara (shell.openExternal sin validar). Esta
// batería extrae el validador real desde main.js y lo ejerce, y verifica
// que el handler lo aplica en sus dos ramas (URL pasada y URL del check).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const mainSrc = fs.readFileSync(path.join(ROOT, "main.js"), "utf8");

function extraerValidador() {
  const inicio = mainSrc.indexOf("function esUrlDeActualizacionOficial(");
  if (inicio < 0) return null;
  const fin = mainSrc.indexOf("\n}\n", inicio);
  if (fin < 0) return null;
  const texto = mainSrc.slice(inicio, fin + 3);
  return new Function(`return ${texto}`)();
}

function textoDelHandler() {
  const inicio = mainSrc.indexOf('ipcMain.handle("app:apply-update"');
  if (inicio < 0) return "";
  const fin = mainSrc.indexOf('ipcMain.handle("', inicio + 10);
  return mainSrc.slice(inicio, fin < 0 ? undefined : fin);
}

test("U-1: el validador existe en main.js y acepta el repo oficial de releases", () => {
  const valida = extraerValidador();
  assert.equal(typeof valida, "function");
  assert.equal(valida("https://github.com/aperezavilez-ai/EDITCOREAI-releases/releases/download/v5.3.8/EDITCOREAI-Setup.exe"), true);
  assert.equal(valida("https://github.com/aperezavilez-ai/EDITCOREAI-releases/releases/latest"), true);
  assert.equal(valida("https://github.com/aperezavilez-ai/EDITCOREAI-releases"), true);
});

test("U-2: repos ajenos o parecidos se rechazan", () => {
  const valida = extraerValidador();
  assert.equal(valida("https://github.com/aperezavilez-ai/EDITCOREAI/releases/latest"), false);
  assert.equal(valida("https://github.com/otro/repo/releases"), false);
  assert.equal(valida("https://github.com/aperezavilez-ai/EDITCOREAI-releases.evil.com/x"), false);
  assert.equal(valida("https://github.com.evil.com/aperezavilez-ai/EDITCOREAI-releases/releases"), false);
});

test("U-3: esquemas no https y valores vacios se rechazan", () => {
  const valida = extraerValidador();
  assert.equal(valida("http://github.com/aperezavilez-ai/EDITCOREAI-releases/releases"), false);
  assert.equal(valida("javascript:alert(1)"), false);
  assert.equal(valida("file:///C:/mal.exe"), false);
  assert.equal(valida(""), false);
  assert.equal(valida(null), false);
  assert.equal(valida(undefined), false);
});

test("U-4: credenciales embebidas en la URL se rechazan", () => {
  const valida = extraerValidador();
  assert.equal(valida("https://user:pass@github.com/aperezavilez-ai/EDITCOREAI-releases/x"), false);
});

test("U-5: el handler valida la URL que le pasa el renderer antes de abrirla", () => {
  const handler = textoDelHandler();
  assert.ok(handler.length > 0, "handler app:apply-update no encontrado");
  const iValida = handler.search(/esUrlDeActualizacionOficial\(downloadUrl\)/);
  const iAbre = handler.search(/openExternal\(downloadUrl\)/);
  assert.ok(iValida >= 0, "el handler no valida downloadUrl");
  assert.ok(iAbre > iValida, "la URL se abre antes de validarla (o no se abre tras validar)");
});

test("U-6: el handler tambien valida la URL que viene del check de actualizaciones", () => {
  const handler = textoDelHandler();
  const usos = (handler.match(/esUrlDeActualizacionOficial\(/g) || []).length;
  assert.ok(usos >= 2, `se esperaban >=2 usos del validador en el handler, hay ${usos}`);
});
