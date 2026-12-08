// ============================================================
// [MEDIDOR ADMIN, 2026-12-03] El consumo interno de EditCoreAI
// (el uso DIRECTO de ME AI del administrador desde el
// escritorio) no dejaba registro por llamada: en el panel
// «Saldo y uso» solo aparecia como la resta ciega del periodo,
// y los periodos mismos morian («Midiendo...») en cuanto una
// recarga cambiaba el limite de ME AI, porque meai_period
// exigia que el snapshot base tuviera el mismo limit_panel
// que el ultimo. La correccion, en tres piezas:
// 1) Migracion: meai_period calcula el delta sobre used_panel
//    (acumulativo, no se toca al recargar) con guarda contra
//    un reinicio del contador (used menor => NULL).
// 2) ai-proxy: ruta admin/record-usage — la app reporta
//    modelo y tokens de cada llamada directa y el servidor la
//    registra con su mismo pricing y cobro 0 (proxy_charge).
// 3) Escritorio: provider.js reporta cada llamada exitosa por
//    la costura onUsageReport; main la registra SOLO si fue
//    ME AI directo y la sesion es del administrador.
// ============================================================
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const logDir = fs.mkdtempSync(path.join(os.tmpdir(), "ec-medidor-"));
process.env.EDITCORE_USER_DATA_PATH = logDir;

const { callChat } = require("../runtime/tools/provider");

function jsonResponse(status, body) {
  const text = JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
    text: async () => text,
  };
}

test("MA-1: callChat reporta la llamada exitosa con el perfil que sirvio y su uso", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => jsonResponse(200, {
    choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 120, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 20 } },
  });
  const reportes = [];
  try {
    const out = await callChat({
      apiBaseUrl: "https://api.meai.cloud/v1",
      apiKey: "token-admin",
      model: "glm-5.2",
      messages: [{ role: "user", content: "hola" }],
      stream: false,
      onUsageReport: (p) => reportes.push(p),
    });
    assert.equal(out.text, "ok");
  } finally {
    global.fetch = originalFetch;
  }
  assert.equal(reportes.length, 1, "la llamada exitosa se reporta una sola vez");
  assert.equal(reportes[0].baseUrl, "https://api.meai.cloud/v1");
  assert.equal(reportes[0].model, "glm-5.2");
  assert.equal(reportes[0].usage.input_tokens, 120);
  assert.equal(reportes[0].usage.output_tokens, 30);
  assert.equal(reportes[0].usage.cache_read_input_tokens, 20);
});

test("MA-2: si sirve el respaldo, el reporte lleva el perfil del respaldo", async () => {
  const { rejectedKeys } = require("../runtime/tools/provider");
  rejectedKeys.clear();
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (init.headers.Authorization === "Bearer token-primario") {
      // El mismo cuerpo de rechazo que usa la bateria del
      // proveedor: es el que su clasificador reconoce como
      // clave rechazada y pasa al respaldo sin reintentar.
      return jsonResponse(401, { error: { message: "无效的令牌" } });
    }
    return jsonResponse(200, {
      choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
  };
  const reportes = [];
  try {
    await callChat({
      apiBaseUrl: "https://api.meai.cloud/v1",
      apiKey: "token-primario",
      model: "glm-5.2",
      messages: [{ role: "user", content: "hola" }],
      stream: false,
      fallbackProfiles: [{ baseUrl: "https://api.meai.cloud/v1", apiKey: "token-respaldo", model: "glm-5.1" }],
      onUsageReport: (p) => reportes.push(p),
    });
  } finally {
    global.fetch = originalFetch;
    rejectedKeys.clear();
  }
  assert.equal(reportes.length, 1);
  assert.equal(reportes[0].model, "glm-5.1", "el reporte es del perfil que realmente sirvio");
});

test("MA-3: la migracion libera el periodo del limite sin perder la guarda", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261004150000_editcoreai_meai_period_limit.sql"), "utf8");
  assert.ok(sql.includes("create or replace function editcoreai.meai_period"), "la migracion no recrea meai_period");
  assert.ok(!sql.includes("base.limit_panel = latest.limit_panel"), "sigue el veneno del limite en el periodo");
  assert.ok(sql.includes("latest.used_panel >= base.used_panel"), "falta la guarda contra reinicio del contador");
  assert.ok(sql.includes("'admin_other_panel'"), "el reparto del periodo cambio de forma");
  assert.ok(sql.includes("'users_panel'") && sql.includes("'admin_proxy_panel'"), "el reparto usuarios/admin-servidor se perdio");
});

test("MA-4: el proxy expone record-usage solo para el admin y cobra por proxy_charge", () => {
  const ts = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "ai-proxy", "index.ts"), "utf8");
  assert.ok(ts.includes('"/v1/admin/record-usage"') || ts.includes("/v1/admin/record-usage"), "falta la ruta record-usage");
  assert.ok(ts.includes("async function handleRecordUsage"), "falta el manejador de record-usage");
  assert.ok(ts.includes('isRecordUsage && account.role !== "admin"'), "la ruta no esta cerrada al administrador");
  assert.ok(ts.includes("await chargeUsage(uid, model, price, pricing.groupRatio, usage)"), "el registro no reutiliza el cobro del proxy (cobro 0 al admin, mismo pricing)");
});

test("MA-5: la cadena de escritorio del medidor esta completa y filtrada", () => {
  const leer = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const auth = leer("runtime/auth-manager.js");
  const prov = leer("runtime/tools/provider.js");
  const adp = leer("runtime/tools/nuevo/adaptador.js");
  const bridge = leer("runtime/chat-kernel-bridge.js");
  const main = leer("main.js");
  assert.ok(auth.includes("async recordAdminUsage"), "auth-manager no tiene recordAdminUsage");
  assert.ok(auth.includes("/functions/v1/ai-proxy/v1/admin/record-usage"), "recordAdminUsage no llama a la ruta del proxy");
  assert.ok(prov.includes("onUsageReport({"), "provider.js no invoca el reporte de uso");
  assert.ok(prov.includes("baseUrl: currentProfile.apiBaseUrl"), "el reporte no lleva el perfil que sirvio");
  assert.ok(adp.includes("onUsageReport: perfil.onUsageReport || null"), "el adaptador no pasa el reporte al proveedor");
  assert.ok(adp.includes("onUsageReport: typeof input.helpers?.onUsageReport"), "el adaptador no toma el reporte de los helpers");
  assert.ok(bridge.includes("onUsageReport: typeof onUsageReport === \"function\""), "el puente no expone la costura onUsageReport");
  assert.ok(main.includes("function reportAdminUsageFromKernel"), "main no define el registrador del medidor");
  assert.ok(main.includes('includes("api.meai.cloud")'), "el registrador no filtra a ME AI directo (lo del proxy contaria doble)");
  assert.ok(main.includes('account.role !== "admin"'), "el registrador no filtra a la sesion del administrador");
  assert.ok((main.match(/onUsageReport: reportAdminUsageFromKernel/g) || []).length >= 3, "el registrador no esta conectado en los sitios de helpers del kernel");
});
