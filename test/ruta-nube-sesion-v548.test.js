"use strict";
// ============================================================
// RUTA DE NUBE POR SESIÓN (v5.4.8) — segundo defecto cazado por
// la prueba del extraño (2026-12-14): en una instalación limpia,
// quien iniciaba sesión NUNCA llegaba a la IA de la nube. Causa:
// isCloudUser() estaba cableado a `return false` en renderer.js,
// así que cloudProviderProfiles() (perfiles con la centinela de
// sesión que el proceso principal desvía al ai-proxy) jamás se
// entregaba; el único perfil usable era Nexus local y el
// selector Auto caía ahí: «[⚡EditCore Nexus] … Completado -
// 0 acciones - 0 archivos», y la guía del primer arranque no
// podía completar su cambio.
//
// La regla fijada por esta batería (tabla de verdad):
//   usuario de nube ⟺ sesión de EditCoreAI activa
//                     Y sin llave ME AI directa (sk-…) configurada.
// Con llave directa manda la ruta directa de siempre (la
// instalación del administrador queda intacta).
//
// Como las baterías hermanas, se evalúan las funciones REALES
// de renderer.js en una vm con el estado en memoria que la app
// tendría (almacén seguro, localStorage legado y la sesión que
// chat-home publica en window.__editcoreSession).
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appRoot = path.join(__dirname, "..");
const renderer = fs.readFileSync(path.join(appRoot, "renderer.js"), "utf8");
const chatHome = fs.readFileSync(path.join(appRoot, "chat-home.js"), "utf8");
const AutoModel = require("../auto-model-selection.js");

function extraer(desde, hasta) {
  const i = renderer.indexOf(desde);
  const j = renderer.indexOf(hasta);
  assert.ok(i >= 0 && j > i, `no se encontró el tramo ${desde} … ${hasta}`);
  return renderer.slice(i, j);
}

// Tramos reales de renderer.js que forman la ruta completa:
// resolver de claves → perfiles (con isCloudUser y la nube) →
// scope Auto y resolvedor del perfil del turno → mapeo de
// opciones y rol (isCurrentUserAdmin).
const TRAMOS = [
  extraer("function resolveProviderApiKey", "function sanitizeProviderIpcError"),
  extraer("function loadProviderProfiles", "function providerKeyForEndpoint"),
  extraer("function currentAutoProviderScope", "function inferChatModeFromModel"),
  extraer("function mapProfileToModelOption", "const USER_MODEL_GROUP_LABEL"),
].join("\n");

const MEAI_PROVIDER_MODELS = [
  "claude-sonnet-4.6",
  "claude-opus-4.8",
  "claude-haiku-4.5",
  "deepseek-v4-pro",
  "qwen3.6-plus",
  "glm-5.2",
];

// Construye el renderer en una vm con un estado dado.
// - store: contenido del almacén seguro (loadJson/saveSecureJson)
// - legacy: contenido de localStorage legado (gafcoreai_providers*)
// - sesion: lo que chat-home publica en window.__editcoreSession
function crearRenderer({ store = {}, legacy = {}, sesion = null } = {}) {
  const saves = [];
  const sandbox = {
    console,
    MEAI_PROVIDER_MODELS,
    PRIMARY_PROVIDER_KEYS: ["meai", "nexus", "groq"],
    HIDDEN_PROVIDER_KEYS: [],
    SINGLE_KEY_PROVIDER_KEYS: ["meai", "nexus", "groq"],
    PROVIDERS: {
      meai: { label: "ME AI Cloud", baseUrl: "https://api.meai.cloud/v1" },
      nexus: { label: "EditCore Nexus v5", baseUrl: "http://127.0.0.1:11435/v1" },
      groq: { label: "EditCore Nube", baseUrl: "" },
    },
    AutoModel,
    loadJson: (key, fallback) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback),
    saveSecureJson: async (key, value) => { saves.push({ key, value }); store[key] = value; },
    localStorage: { getItem: (key) => (Object.prototype.hasOwnProperty.call(legacy, key) ? legacy[key] : null) },
    window: { __editcoreSession: sesion, __editcoreRealSession: sesion },
    $: () => null,
    state: { lastAutoResolvedModel: "", autoUpstreamUsage: { meai: 0 }, autoModelUsage: {} },
    cachedModelCapabilities: {},
    capabilitiesLoadedAt: 0,
    // La siembra de perfiles por defecto tiene sus propias
    // baterías; aquí el fixture YA es el estado sembrado, así
    // que la función se sustituye por la identidad y el tramo
    // real que se ejerce es la decisión de ruta.
    ensureDefaultProviderProfiles: (profiles) => profiles,
    loadCustomProviders: () => [],
  };
  // verifiedChatModelOptions real vive fuera del tramo; aquí se
  // deriva de los perfiles REALES con el mapeo REAL de opciones.
  vm.runInNewContext(
    `${TRAMOS}\n` +
    `globalThis.__api = { isCloudUser, esUsuarioNube, llaveMeaiDirectaReal, hayLlaveMeaiDirecta,
       haySesionEditCoreActiva, loadProviderProfiles, saveProviderProfiles, cloudProviderProfiles,
       loadCloudModels, resolveActiveChatProfile, isCurrentUserAdmin, mapProfileToModelOption };`,
    sandbox,
  );
  const api = sandbox.__api;
  api.verifiedChatModelOptions = () => api.loadProviderProfiles()
    .filter((p) => p && p.model && ["active", "enabled"].includes(p.status))
    .map((p) => api.mapProfileToModelOption(p, new Map()));
  sandbox.verifiedChatModelOptions = api.verifiedChatModelOptions;
  return { api, saves, store };
}

const SESION_USUARIO = { isAuthenticated: true, user: { email: "cliente@example.com", isAdmin: false, role: "user" } };
const SESION_ADMIN = { isAuthenticated: true, user: { email: "admin@example.com", isAdmin: true, role: "admin" } };

// El estado sembrado de una instalación limpia: perfiles ME AI
// activos pero SIN clave, y Nexus con su marca local.
const PERFILES_SIN_CLAVE = [
  { id: "meai:claude-sonnet-4.6", providerKey: "meai", providerName: "ME AI Cloud", baseUrl: "https://api.meai.cloud/v1", apiKey: "", model: "claude-sonnet-4.6", status: "active" },
  { id: "nexus:editcore-nexus-v5", providerKey: "nexus", providerName: "EditCore Nexus v5", baseUrl: "http://127.0.0.1:11435/v1", apiKey: "local-no-key", model: "editcore-nexus-v5", status: "active" },
];

// La configuración de la instalación del administrador: su
// llave ME AI directa guardada en un perfil.
const PERFILES_CON_LLAVE = [
  { id: "meai:claude-sonnet-4.6", providerKey: "meai", providerName: "ME AI Cloud", baseUrl: "https://api.meai.cloud/v1", apiKey: "sk-llave-directa-del-admin", model: "claude-sonnet-4.6", status: "active" },
  { id: "nexus:editcore-nexus-v5", providerKey: "nexus", providerName: "EditCore Nexus v5", baseUrl: "http://127.0.0.1:11435/v1", apiKey: "local-no-key", model: "editcore-nexus-v5", status: "active" },
];

test("v5.4.8: el cableado a false desapareció de renderer.js", () => {
  assert.doesNotMatch(renderer, /function isCloudUser\(\) \{\s*return false;\s*\}/);
  assert.match(renderer, /function esUsuarioNube\(/);
  assert.match(renderer, /window\.__editcoreSession/);
});

test("v5.4.8: tabla de verdad pura de esUsuarioNube", () => {
  const { api } = crearRenderer({});
  assert.equal(api.esUsuarioNube({ sesionActiva: false, llaveDirecta: false }), false);
  assert.equal(api.esUsuarioNube({ sesionActiva: true, llaveDirecta: false }), true);
  assert.equal(api.esUsuarioNube({ sesionActiva: true, llaveDirecta: true }), false);
  assert.equal(api.esUsuarioNube({ sesionActiva: false, llaveDirecta: true }), false);
  assert.equal(api.esUsuarioNube({}), false);
});

test("v5.4.8: qué cuenta como llave directa (sk- real; centinela y marca local no)", () => {
  const { api } = crearRenderer({});
  assert.equal(api.llaveMeaiDirectaReal("sk-abc123"), true);
  assert.equal(api.llaveMeaiDirectaReal("  sk-abc123  "), true);
  assert.equal(api.llaveMeaiDirectaReal("editcore-session"), false);
  assert.equal(api.llaveMeaiDirectaReal("local-no-key"), false);
  assert.equal(api.llaveMeaiDirectaReal(""), false);
  assert.equal(api.llaveMeaiDirectaReal(null), false);
});

test("v5.4.8 (a): sin sesión no hay usuario de nube, aunque no haya llave", () => {
  const { api } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    sesion: null,
  });
  assert.equal(api.haySesionEditCoreActiva(), false);
  assert.equal(api.isCloudUser(), false);
  const perfiles = api.loadProviderProfiles();
  assert.ok(perfiles.length > 0);
  assert.ok(perfiles.every((p) => !String(p.id).startsWith("cloud:")), "sin sesión no se entregan perfiles de nube");
});

test("v5.4.8 (b): sesión sin llave directa ⇒ perfiles cloud: con la centinela", async () => {
  const { api, saves } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    sesion: SESION_USUARIO,
  });
  assert.equal(api.isCloudUser(), true);
  await api.loadCloudModels();
  const perfiles = api.loadProviderProfiles();
  assert.ok(perfiles.length > 0, "deben existir perfiles de nube");
  for (const p of perfiles) {
    assert.ok(String(p.id).startsWith("cloud:"), `id de nube esperado: ${p.id}`);
    assert.equal(p.providerKey, "meai");
    assert.equal(p.apiKey, "editcore-session");
    assert.equal(p.status, "active");
  }
  assert.ok(!perfiles.some((p) => p.providerKey === "nexus"), "un usuario de nube no recibe Nexus en su lista");
  // Y guardar perfiles siendo usuario de nube NO pisa el almacén local.
  await api.saveProviderProfiles(perfiles);
  assert.ok(!saves.some((s) => s.key === "editcore-provider-profiles"), "saveProviderProfiles no debe escribir para un usuario de nube");
});

test("v5.4.8 (c): sesión + llave sk- en un perfil ⇒ ruta directa intacta (instalación del administrador)", async () => {
  const { api, saves } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_CON_LLAVE },
    sesion: SESION_ADMIN,
  });
  assert.equal(api.hayLlaveMeaiDirecta(), true);
  assert.equal(api.isCloudUser(), false);
  const perfiles = api.loadProviderProfiles();
  const meai = perfiles.find((p) => p.providerKey === "meai" && p.model === "claude-sonnet-4.6");
  assert.ok(meai, "el perfil local ME AI sigue presente");
  assert.equal(meai.apiKey, "sk-llave-directa-del-admin");
  assert.ok(!perfiles.some((p) => String(p.id).startsWith("cloud:")), "con llave directa no se entregan perfiles de nube");
  // Y el guardado de perfiles sigue funcionando (no es usuario de nube).
  await api.saveProviderProfiles(perfiles);
  assert.ok(saves.some((s) => s.key === "editcore-provider-profiles"), "con llave directa el guardado local sigue activo");
});

test("v5.4.8 (c2): la llave directa también se detecta en la config de proveedores y en la del chat", () => {
  const porConfig = crearRenderer({
    store: { "editcore-providers": { meai: { apiKey: "sk-desde-config" } }, "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    sesion: SESION_USUARIO,
  });
  assert.equal(porConfig.api.isCloudUser(), false);

  const porChat = crearRenderer({
    store: { "editcore-chat-config": { providerKey: "meai", apiKey: "sk-desde-chat" }, "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    sesion: SESION_USUARIO,
  });
  assert.equal(porChat.api.isCloudUser(), false);

  const porLegado = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    legacy: { gafcoreai_providers_v3: JSON.stringify({ meai: { apiKey: "sk-legada" } }) },
    sesion: SESION_USUARIO,
  });
  assert.equal(porLegado.api.isCloudUser(), false);
});

test("v5.4.8 (d): en Auto, instalación limpia con sesión resuelve un perfil cloud: y NO Nexus", () => {
  const { api } = crearRenderer({
    store: {
      "editcore-provider-profiles": PERFILES_SIN_CLAVE,
      "editcore-chat-config": { modelSelectionMode: "auto", autoProviderScope: "meai", remember: true },
    },
    sesion: SESION_USUARIO,
  });
  const elegido = api.resolveActiveChatProfile({ isAgent: true, usesProjectTools: true });
  assert.ok(elegido, "el resolvedor Auto debe entregar un perfil");
  assert.ok(String(elegido.id).startsWith("cloud:"), `se esperaba un perfil cloud:, llegó ${elegido.id}`);
  assert.equal(elegido.providerKey, "meai");
  assert.equal(elegido.apiKey, "editcore-session");
  assert.notEqual(elegido.providerKey, "nexus");
});

test("v5.4.8 (d2): en Auto sin sesión, el mismo estado fresco NO resuelve nube", () => {
  const { api } = crearRenderer({
    store: {
      "editcore-provider-profiles": PERFILES_SIN_CLAVE,
      "editcore-chat-config": { modelSelectionMode: "auto", autoProviderScope: "meai", remember: true },
    },
    sesion: null,
  });
  const elegido = api.resolveActiveChatProfile({ isAgent: true, usesProjectTools: true });
  assert.ok(!elegido || !String(elegido.id).startsWith("cloud:"), "sin sesión jamás se resuelve un perfil de nube");
});

test("v5.4.8: la guía del primer arranque hereda la misma resolución (manda por el chat normal)", () => {
  // La guía no tiene ruta propia: inyecta su orden en el chat del
  // renderer (sendChatPrompt → triggerChatSend), que resuelve el
  // perfil con resolveActiveChatProfile — la misma ruta fijada
  // por esta batería.
  assert.match(chatHome, /window\.sendChatPrompt\(guiaInfo\?\.tarea\?\.prompt/);
  assert.match(renderer, /window\.sendChatPrompt = \(text\) => triggerChatSend\(text\);/);
});
