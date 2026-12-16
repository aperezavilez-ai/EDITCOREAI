"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { unifyMeaiSecureState, pickMeaiKey } = require("../runtime/meai-single-key");

const root = path.resolve(__dirname, "..");

test("todos los modelos ME AI usan la clave de claude-sonnet-4.6", () => {
  const { state, changed } = unifyMeaiSecureState({
    "editcore-providers": { meai: { apiKey: "sk-vieja" } },
    "editcore-provider-profiles": [
      { id: "meai:claude-sonnet-4.6", providerKey: "meai", model: "claude-sonnet-4.6", apiKey: "sk-buena", status: "active" },
      { id: "meai:glm-5.2", providerKey: "meai", model: "glm-5.2", apiKey: "sk-otra", status: "active" },
      { id: "meai:qwen3.6-plus", providerKey: "meai", model: "qwen3.6-plus", apiKey: "", status: "" },
    ],
  });
  assert.equal(changed, true);
  assert.equal(state["editcore-providers"].meai.apiKey, "sk-buena");
  assert.equal(state["editcore-providers"].meai.singleKey, true);
  assert.ok(state["editcore-provider-profiles"].every((p) => p.apiKey === "sk-buena"));
});

test("pickMeaiKey ya no resucita la llave desde el entorno ni desde .env", () => {
  // [CIERRE DE RESURRECCIÓN — FASE 4] Con el entorno cargado a
  // propósito, sin llave en el proveedor ni en los perfiles el
  // resultado es vacío: la llave entra solo por el estado
  // guardado que el usuario configuró.
  const previas = { a: process.env.EDITCOREAI_MEAI_API_KEY, b: process.env.MEAI_API_KEY };
  process.env.EDITCOREAI_MEAI_API_KEY = "sk-del-entorno";
  process.env.MEAI_API_KEY = "sk-del-entorno";
  try {
    assert.equal(pickMeaiKey({}, []), "");
    assert.equal(pickMeaiKey({ apiKey: "" }, [{ providerKey: "otro", apiKey: "sk-ajena", status: "active" }]), "");
    // Y con llave en los perfiles, esa manda (no la del entorno).
    assert.equal(pickMeaiKey({}, [
      { providerKey: "meai", model: "glm-5.2", apiKey: "sk-guardada", status: "active" },
    ]), "sk-guardada");
  } finally {
    if (previas.a === undefined) delete process.env.EDITCOREAI_MEAI_API_KEY; else process.env.EDITCOREAI_MEAI_API_KEY = previas.a;
    if (previas.b === undefined) delete process.env.MEAI_API_KEY; else process.env.MEAI_API_KEY = previas.b;
  }
});

test("tras unificar, la clave del panel manda (el admin puede cambiarla)", () => {
  assert.equal(pickMeaiKey({ apiKey: "sk-nueva", singleKey: true }, [
    { providerKey: "meai", model: "claude-sonnet-4.6", apiKey: "sk-buena", status: "active" },
  ]), "sk-nueva");
});

// [PROVEEDOR RETIRADO — decisión del dueño 2026-11-09] Antes este test
// afirmaba que el segundo gateway "seguía disponible para el administrador";
// ese proveedor ya no existe. El mecanismo vigente que se verifica es el
// mismo con un proveedor custom del usuario: la unificación de la clave ME AI
// no toca perfiles ajenos y restaura los que estaban ocultos.
test("la unificación ME AI no toca otros proveedores y restaura sus perfiles ocultos", () => {
  const { state } = unifyMeaiSecureState({
    "editcore-providers": { meai: { apiKey: "sk-meai", singleKey: true } },
    "editcore-provider-profiles": [
      { id: "custom:otro:gpt-x", providerKey: "custom:otro", model: "gpt-x", apiKey: "sk-otro", status: "hidden", hiddenStatus: "active" },
      { id: "custom:otro:gpt-y", providerKey: "custom:otro", model: "gpt-y", apiKey: "sk-otro2", status: "active" },
    ],
    "editcore-chat-config": { providerKey: "custom:otro", model: "gpt-x", apiKey: "sk-otro", modelSelectionMode: "auto", autoProviderScope: "all" },
  });
  const [restored, kept] = state["editcore-provider-profiles"];
  assert.equal(restored.status, "active");
  assert.equal("hiddenStatus" in restored, false);
  assert.equal(restored.apiKey, "sk-otro");
  assert.equal(kept.status, "active");
  const chat = state["editcore-chat-config"];
  assert.equal(chat.providerKey, "custom:otro");
  assert.equal(chat.apiKey, "sk-otro");
  assert.equal(chat.autoProviderScope, "all");
});

test("el estado ya unificado no se reescribe", () => {
  const first = unifyMeaiSecureState({
    "editcore-providers": { meai: { apiKey: "sk-meai" } },
    "editcore-provider-profiles": [{ providerKey: "meai", model: "glm-5", apiKey: "sk-meai", status: "active" }],
  }).state;
  assert.equal(unifyMeaiSecureState(first).changed, false);
});

test("main aplica la regla al leer y al guardar la bóveda", () => {
  const main = fs.readFileSync(path.join(root, "main.js"), "utf8");
  const uses = main.match(/require\("\.\/runtime\/meai-single-key"\)\.unifyMeaiSecureState/g) || [];
  assert.ok(uses.length >= 2);
  // [HIGIENE FASE 2, 2026-12-14] La aserción anterior fijaba la
  // presencia de la resurrección de llaves (la guarda
  // meaiAlreadyConfigured de la inyección desde .meai-keys.local).
  // Esa inyección se eliminó de raíz: lo que esta batería fija
  // ahora es su AUSENCIA — ninguna llave entra a la bóveda desde
  // archivos del disco ni desde el entorno al arrancar.
  assert.doesNotMatch(main, /meaiAlreadyConfigured/);
  assert.doesNotMatch(main, /function gatewayToolsDir/);
  assert.doesNotMatch(main, /function readLocalKeysFile/);
  assert.doesNotMatch(main, /require\("\.\/runtime\/meai-single-key"\)\.resolveMeaiEnvKey/);
});

// [PROVEEDOR RETIRADO — decisión del dueño 2026-11-09] El panel ya solo
// ofrece ME AI: PRIMARY_PROVIDER_KEYS = ["meai"] y los scopes Auto del admin
// son "all" y "meai" (el scope del gateway retirado desapareció).
// [ACTUALIZADO 2026-11-26 — decisión de Luis] Groq entra como motor
// de nube APARTE («EditCore Nube»), sin mezclarse con Nexus: pasa a
// ser proveedor principal y de llave única junto a meai y nexus.
// [RE-APUNTADO 2026-11-26 — Corrección 11] El menú del chat
// construye las filas Auto POR PROVEEDOR (Auto · ME AI, Auto ·
// EditCore Nube) desde PRIMARY_PROVIDER_KEYS con
// isScopedAutoProvider; la aserción de autoScopes sigue la
// construcción nueva (arreglo base + filas por ámbito).
test("panel: ME AI con una sola clave como único proveedor principal", () => {
  const renderer = fs.readFileSync(path.join(root, "renderer.js"), "utf8");
  assert.match(renderer, /const PRIMARY_PROVIDER_KEYS = \["meai"(?:,\s*"nexus")?(?:,\s*"groq")?\];/);
  assert.match(renderer, /const HIDDEN_PROVIDER_KEYS = \[\];/);
  assert.match(renderer, /const SINGLE_KEY_PROVIDER_KEYS = \["meai"(?:,\s*"nexus")?(?:,\s*"groq")?\];/);
  assert.match(renderer, /api\.hidden = true;/);
  assert.match(renderer, /async function verifyAllSingleKeyModels\(key\)/);
  assert.match(renderer, /const autoScopes = \[\{ scope: "meai", title: "Auto"[\s\S]*?isScopedAutoProvider/);
});
