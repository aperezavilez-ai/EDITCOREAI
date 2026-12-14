"use strict";
// ============================================================
// SEÑAL DE SESIÓN PROPIA DEL RENDERER (v5.4.9) — tercer defecto
// cazado por la prueba del extraño (2026-12-14): con la v5.4.8
// la ruta de nube ya decidía bien SI la sesión estaba publicada,
// pero window.__editcoreSession SOLO la publica
// refreshCreditsAndProfileUI() de chat-home.js (la UI de
// créditos del inicio). El chat de proyecto jamás pide la sesión
// a main, aunque preload expone editcoreAuth.getSession() y
// editcoreAuth.onSessionChanged() y main difunde
// «auth:session-changed». En la app empaquetada los turnos
// corrieron con la variable sin publicar ⇒ «sin sesión» ⇒
// loadProviderProfiles() devolvió los perfiles locales por
// defecto ⇒ Auto cayó a Nexus local («0 acciones - 0 archivos»)
// por tercera vez. En la instalación del administrador su llave
// directa enmascara el defecto.
//
// La corrección fijada por esta batería: el renderer es dueño
// de su señal — al arrancar (boot) pide la sesión a main con
// editcoreAuth.getSession(), la publica con la misma forma que
// chat-home (la real en __editcoreRealSession y la misma en
// __editcoreSession; sin autenticar, null) y se suscribe a
// onSessionChanged para republicar en cada cambio.
// haySesionEditCoreActiva() lee primero esa señal propia y
// mantiene las variables de window como respaldo. La tabla de
// verdad de la v5.4.8 NO cambia: sesión activa Y sin llave
// directa (sk-…) ⇒ nube; con llave ⇒ ruta directa intacta.
//
// Como las baterías hermanas, se evalúan las funciones REALES
// de renderer.js en una vm; el puente editcoreAuth es un doble
// controlable (la sesión llega SOLO por él: chat-home nunca
// publica nada en estos escenarios).
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appRoot = path.join(__dirname, "..");
const renderer = fs.readFileSync(path.join(appRoot, "renderer.js"), "utf8");
const AutoModel = require("../auto-model-selection.js");

function extraer(desde, hasta) {
  const i = renderer.indexOf(desde);
  const j = renderer.indexOf(hasta);
  assert.ok(i >= 0 && j > i, `no se encontró el tramo ${desde} … ${hasta}`);
  return renderer.slice(i, j);
}

// Los mismos tramos reales de la batería de la v5.4.8: el tramo
// de perfiles ya incluye la señal propia (v5.4.9) porque vive
// entre loadProviderProfiles y providerKeyForEndpoint.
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

// Puente editcoreAuth controlable: getSession queda pendiente
// hasta que la prueba lo resuelve (como el IPC real) y
// onSessionChanged guarda los oyentes para difundir a mano.
function crearPuente() {
  const puente = {
    oyentes: [],
    pendientes: [],
    llamadasGetSession: 0,
    getSession() {
      puente.llamadasGetSession += 1;
      return new Promise((resolve) => puente.pendientes.push(resolve));
    },
    onSessionChanged(callback) {
      puente.oyentes.push(callback);
      return () => {};
    },
    resolverSesion(sesion) {
      const pendientes = puente.pendientes.splice(0);
      for (const resolve of pendientes) resolve(sesion);
    },
    difundir(sesion) {
      for (const callback of [...puente.oyentes]) callback(sesion);
    },
  };
  return puente;
}

const flush = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

// Construye el renderer en una vm. chat-home NUNCA publica:
// window.__editcoreSession nace en null y solo puede cambiar
// por la señal propia del renderer (o a mano, en la prueba del
// respaldo).
function crearRenderer({ store = {}, legacy = {}, puente = null } = {}) {
  const saves = [];
  const ventana = { __editcoreSession: null, __editcoreRealSession: null };
  if (puente) ventana.editcoreAuth = puente;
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
    window: ventana,
    $: () => null,
    state: { lastAutoResolvedModel: "", autoUpstreamUsage: { meai: 0 }, autoModelUsage: {} },
    cachedModelCapabilities: {},
    capabilitiesLoadedAt: 0,
    ensureDefaultProviderProfiles: (profiles) => profiles,
    loadCustomProviders: () => [],
  };
  vm.runInNewContext(
    `${TRAMOS}\n` +
    `globalThis.__api = { isCloudUser, esUsuarioNube, llaveMeaiDirectaReal, hayLlaveMeaiDirecta,
       haySesionEditCoreActiva, publicarSesionDelRenderer, iniciarSesionPropiaDelRenderer,
       loadProviderProfiles, saveProviderProfiles, cloudProviderProfiles,
       loadCloudModels, resolveActiveChatProfile, isCurrentUserAdmin, mapProfileToModelOption };`,
    sandbox,
  );
  const api = sandbox.__api;
  api.verifiedChatModelOptions = () => api.loadProviderProfiles()
    .filter((p) => p && p.model && ["active", "enabled"].includes(p.status))
    .map((p) => api.mapProfileToModelOption(p, new Map()));
  sandbox.verifiedChatModelOptions = api.verifiedChatModelOptions;
  return { api, saves, store, ventana };
}

const SESION_USUARIO = { isAuthenticated: true, user: { email: "cliente@example.com", isAdmin: false, role: "user" } };
const SESION_ADMIN = { isAuthenticated: true, user: { email: "admin@example.com", isAdmin: true, role: "admin" } };
const SIN_SESION = { isAuthenticated: false, user: null };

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

test("v5.4.9: el arranque (boot) enciende la señal propia y el renderer pide la sesión a main", () => {
  const inicioBoot = renderer.indexOf("async function boot()");
  assert.ok(inicioBoot >= 0, "boot() debe existir");
  assert.ok(
    renderer.slice(inicioBoot, inicioBoot + 300).includes("iniciarSesionPropiaDelRenderer();"),
    "boot() debe llamar iniciarSesionPropiaDelRenderer() al arrancar",
  );
  assert.match(renderer, /function iniciarSesionPropiaDelRenderer\(\)/);
  assert.match(renderer, /window\.editcoreAuth/);
  assert.match(renderer, /auth\.getSession\(\)/);
  assert.match(renderer, /auth\.onSessionChanged\(\(sesion\) => publicarSesionDelRenderer\(sesion\)\)/);
});

test("v5.4.9 (empaquetado): sin que chat-home publique nada, la sesión llega SOLO por el getSession del renderer ⇒ nube sin Nexus", async () => {
  const puente = crearPuente();
  const { api, ventana } = crearRenderer({
    store: {
      "editcore-provider-profiles": PERFILES_SIN_CLAVE,
      "editcore-chat-config": { modelSelectionMode: "auto", autoProviderScope: "meai", remember: true },
    },
    puente,
  });

  // El instante del defecto: la variable de window está sin
  // publicar y main aún no responde ⇒ todavía no hay nube.
  assert.equal(ventana.__editcoreSession, null);
  assert.equal(api.haySesionEditCoreActiva(), false);
  assert.equal(api.isCloudUser(), false);

  api.iniciarSesionPropiaDelRenderer();
  assert.equal(puente.llamadasGetSession, 1, "el renderer pidió la sesión a main una vez");
  assert.equal(puente.oyentes.length, 1, "el renderer quedó suscrito a auth:session-changed");
  assert.equal(api.isCloudUser(), false, "sin respuesta de main todavía no se inventa la sesión");

  // Main responde con la sesión del usuario: el renderer la
  // publica con la forma de chat-home y la ruta gira a nube.
  puente.resolverSesion(SESION_USUARIO);
  await flush();
  assert.equal(ventana.__editcoreRealSession, SESION_USUARIO);
  assert.equal(ventana.__editcoreSession, SESION_USUARIO);
  assert.equal(api.haySesionEditCoreActiva(), true);
  assert.equal(api.isCloudUser(), true);

  await api.loadCloudModels();
  const perfiles = api.loadProviderProfiles();
  assert.ok(perfiles.length > 0, "deben existir perfiles de nube");
  for (const p of perfiles) {
    assert.ok(String(p.id).startsWith("cloud:"), `id de nube esperado: ${p.id}`);
    assert.equal(p.providerKey, "meai");
    assert.equal(p.apiKey, "editcore-session");
  }
  assert.ok(!perfiles.some((p) => p.providerKey === "nexus"), "un usuario de nube no recibe Nexus en su lista");

  // Y el turno en Auto resuelve un perfil cloud:, NO Nexus:
  // es exactamente el turno que la guía del primer arranque
  // manda por el chat normal.
  const elegido = api.resolveActiveChatProfile({ isAgent: true, usesProjectTools: true });
  assert.ok(elegido, "el resolvedor Auto debe entregar un perfil");
  assert.ok(String(elegido.id).startsWith("cloud:"), `se esperaba un perfil cloud:, llegó ${elegido.id}`);
  assert.notEqual(elegido.providerKey, "nexus");
});

test("v5.4.9 (difusión): session-changed con sesión ⇒ nube; difusión de logout ⇒ no nube", async () => {
  const puente = crearPuente();
  const { api, ventana } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    puente,
  });
  api.iniciarSesionPropiaDelRenderer();
  puente.resolverSesion(SIN_SESION);
  await flush();
  assert.equal(api.haySesionEditCoreActiva(), false);
  assert.equal(api.isCloudUser(), false);
  assert.equal(ventana.__editcoreSession, null, "sin autenticar se publica null, como chat-home");

  // Login: main difunde la sesión y el renderer la republica.
  puente.difundir(SESION_USUARIO);
  assert.equal(api.haySesionEditCoreActiva(), true);
  assert.equal(api.isCloudUser(), true);
  assert.ok(api.loadProviderProfiles().every((p) => String(p.id).startsWith("cloud:")));

  // Logout: la difusión sin autenticar apaga la ruta de nube.
  puente.difundir(SIN_SESION);
  assert.equal(api.haySesionEditCoreActiva(), false);
  assert.equal(api.isCloudUser(), false);
  assert.equal(ventana.__editcoreRealSession, null);
  const perfiles = api.loadProviderProfiles();
  assert.ok(!perfiles.some((p) => String(p.id).startsWith("cloud:")), "tras el logout no se entregan perfiles de nube");

  // Una difusión en null (main sin sesión) tampoco la enciende.
  puente.difundir(null);
  assert.equal(api.isCloudUser(), false);
});

test("v5.4.9 (admin): con llave sk- la sesión por el puente NO enciende la nube — la ruta directa queda intacta", async () => {
  const puente = crearPuente();
  const { api, saves } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_CON_LLAVE },
    puente,
  });
  api.iniciarSesionPropiaDelRenderer();
  puente.resolverSesion(SESION_ADMIN);
  await flush();
  assert.equal(api.haySesionEditCoreActiva(), true);
  assert.equal(api.hayLlaveMeaiDirecta(), true);
  assert.equal(api.isCloudUser(), false);
  const perfiles = api.loadProviderProfiles();
  const meai = perfiles.find((p) => p.providerKey === "meai" && p.model === "claude-sonnet-4.6");
  assert.ok(meai, "el perfil local ME AI sigue presente");
  assert.equal(meai.apiKey, "sk-llave-directa-del-admin");
  assert.ok(!perfiles.some((p) => String(p.id).startsWith("cloud:")), "con llave directa no se entregan perfiles de nube");
  await api.saveProviderProfiles(perfiles);
  assert.ok(saves.some((s) => s.key === "editcore-provider-profiles"), "con llave directa el guardado local sigue activo");
});

test("v5.4.9 (sin puente): editcoreAuth ausente ⇒ sin excepción y comportamiento previo (respaldo de window)", async () => {
  const { api, ventana } = crearRenderer({
    store: { "editcore-provider-profiles": PERFILES_SIN_CLAVE },
    puente: null,
  });
  assert.equal(ventana.editcoreAuth, undefined);
  assert.doesNotThrow(() => api.iniciarSesionPropiaDelRenderer());
  await flush();
  assert.equal(api.haySesionEditCoreActiva(), false);
  assert.equal(api.isCloudUser(), false);

  // El respaldo sigue vivo: si chat-home publica la sesión en
  // window (su camino de siempre), la ruta la reconoce igual.
  ventana.__editcoreSession = SESION_USUARIO;
  assert.equal(api.haySesionEditCoreActiva(), true);
  assert.equal(api.isCloudUser(), true);
});
