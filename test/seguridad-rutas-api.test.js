"use strict";

// [CORRECCIÓN SEGURIDAD 3 — 2026-11-30] Los vercel.json anunciaban rutas
// /api/* hacia archivos que no existen (web-portal/api/ nunca existió en
// este árbol; lo real vive en las Edge Functions de Supabase). Esta
// batería fija el invariante: ninguna ruta puede apuntar a un archivo
// local inexistente que el build tampoco genere, y las rutas vivas
// (descarga, SPA, login, app) quedan intactas.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function leerJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

// Archivos que el build genera dentro de web-portal (scripts/write-web-config.js).
function generadosPorBuild() {
  const src = fs.readFileSync(path.join(ROOT, "scripts", "write-web-config.js"), "utf8");
  const set = new Set();
  for (const m of src.matchAll(/path\.join\(webDir,\s*"([^"]+)"/g)) set.add(m[1]);
  return set;
}

function destinosLocales(cfg, baseDir) {
  const out = [];
  const rutas = [...(cfg.routes || []), ...(cfg.rewrites || [])];
  for (const r of rutas) {
    const dest = r.dest || r.destination || "";
    if (!dest || /^https?:\/\//i.test(dest)) continue; // externo: no es archivo local
    if (!/\.[a-z0-9]+$/i.test(dest)) continue; // sin extensión: no es un archivo destino
    out.push({ src: r.src || r.source || "", dest, baseDir });
  }
  return out;
}

test("R-1: el vercel.json raiz ya no anuncia las cuatro rutas /api muertas", () => {
  const cfg = leerJson("vercel.json");
  const srcs = (cfg.routes || []).map((r) => r.src);
  for (const muerta of ["/api/chat", "/api/create-checkout", "/api/webhook-stripe", "/api/webhook-mercadopago"]) {
    assert.ok(!srcs.includes(muerta), `la ruta muerta ${muerta} sigue en vercel.json`);
  }
});

test("R-2: ninguna ruta de ningun vercel.json apunta a un archivo local inexistente", () => {
  const generados = generadosPorBuild();
  const casos = [
    ...destinosLocales(leerJson("vercel.json"), ROOT),
    ...destinosLocales(leerJson(path.join("web-portal", "vercel.json")), path.join(ROOT, "web-portal")),
  ];
  assert.ok(casos.length > 0);
  for (const c of casos) {
    const rel = c.dest.replace(/^\//, "");
    const enArbol = fs.existsSync(path.join(c.baseDir, rel)) || fs.existsSync(path.join(ROOT, rel));
    const enBuild = generados.has(path.basename(rel));
    assert.ok(enArbol || enBuild, `destino inexistente: ${c.dest} (desde ${c.src || "rewrite"})`);
  }
});

test("R-3: las rutas vivas del vercel.json raiz quedan intactas", () => {
  const cfg = leerJson("vercel.json");
  const rutas = cfg.routes || [];
  const descarga = rutas.find((r) => r.src === "/(download|descargar)");
  assert.ok(descarga, "falta la ruta de descarga");
  assert.match(descarga.dest, /github\.com\/aperezavilez-ai\/EDITCOREAI-releases/);
  assert.equal(descarga.status, 302);
  assert.ok(rutas.some((r) => r.handle === "filesystem"), "falta el handle filesystem");
  assert.ok(rutas.some((r) => r.src === "/(.*)" && /index\.html$/.test(r.dest || "")), "falta el catch-all a index.html");
});

test("R-4: el vercel.json del portal ya no reescribe /api y conserva login/descarga", () => {
  const cfg = leerJson(path.join("web-portal", "vercel.json"));
  const rewrites = cfg.rewrites || [];
  assert.ok(!rewrites.some((r) => String(r.source || "").startsWith("/api")), "sigue la reescritura /api en el portal");
  assert.ok(rewrites.some((r) => r.source === "/login"), "falta la reescritura /login");
  assert.ok(rewrites.some((r) => r.source === "/(download|descargar)"), "falta la reescritura de descarga");
});
