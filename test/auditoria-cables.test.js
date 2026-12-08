// Bateria de la AUDITORIA DE CABLES (2026-12-01). Antes de
// publicar la v5.4.1, Luis ordeno analizar todo el proceso de
// agentes, subagentes, herramientas y skills y corregir los
// cables rotos. Dos roturas probadas con sonda:
//  C-1: investigar_ultimos_30_dias estaba registrada, visible y
//       clasificada, pero la via texto no la rescataba: el
//       bloque json perfecto se descartaba en silencio ([]).
//       En la ruta del modelo propio, que solo habla texto, la
//       herramienta no existia (mismo defecto de la Correccion 6).
//  C-3/C-4: el emparejador de skills puntuaba tokens contra un
//       catalogo en ingles: «revisa la seguridad de mi app»
//       activaba skills de video y «quiero una presentacion con
//       diapositivas» no activaba ninguna. El puente ES->EN de la
//       consulta corrige el mecanismo sin tocar las skills.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { parseTextToolCalls } = require("../runtime/tools/parse-text-tools");
const engine = require("../runtime/skills-engine");

test("C-1: la via texto rescata investigar_ultimos_30_dias", () => {
  const texto = "Voy a investigar eso ahora.\n```json\n{\"tool\": \"investigar_ultimos_30_dias\", \"args\": {\"tema\": \"AI coding agents\"}}\n```";
  const llamadas = parseTextToolCalls(texto);
  assert.equal(llamadas.length, 1, "la llamada en texto se descarto en silencio");
  assert.equal(llamadas[0].function.name, "investigar_ultimos_30_dias");
  assert.match(llamadas[0].function.arguments, /AI coding agents/);
});

test("C-2: la via texto sigue rescatando delegate_parallel (blindaje C6)", () => {
  const texto = "```json\n{\"tool\": \"delegate_parallel\", \"args\": {\"tasks\": [{\"role\": \"explorer\", \"task\": \"lista archivos\"}]}}\n```";
  const llamadas = parseTextToolCalls(texto);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].function.name, "delegate_parallel");
});

function skillsReales() {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), "cables-ud-"));
  return engine.listAllSkills({ projectRoot: path.join(__dirname, ".."), userDataPath: ud });
}

test("C-3: «revisa la seguridad de mi app» activa una skill de seguridad", () => {
  const m = engine.matchSkillsForPrompt("revisa la seguridad de mi app", skillsReales());
  const nombres = m.map((s) => s.name);
  assert.ok(nombres.some((n) => /security|seguridad/.test(n)), `ninguna skill de seguridad en: ${nombres.join(", ")}`);
});

test("C-4: «quiero una presentacion con diapositivas» activa slideshow", () => {
  const m = engine.matchSkillsForPrompt("quiero una presentacion con diapositivas", skillsReales());
  const nombres = m.map((s) => s.name);
  assert.ok(nombres.includes("slideshow"), `slideshow no activo: ${nombres.join(", ") || "(ninguna)"}`);
});

test("C-5: sin regresion del emparejador (investigacion, saludo, landing)", () => {
  const all = skillsReales();
  const inv = engine.matchSkillsForPrompt("investiga que se dice de AI coding agents en los ultimos 30 dias", all).map((s) => s.name);
  assert.ok(inv.includes("last30days"), `last30days no activo: ${inv.join(", ")}`);
  const saludo = engine.matchSkillsForPrompt("hola, como estas", all);
  assert.equal(saludo.length, 0, "un saludo no debe activar skills");
  const landing = engine.matchSkillsForPrompt("crea una landing page para mi negocio de tacos", all).map((s) => s.name);
  assert.ok(landing.some((n) => /frontend|design|marketing/.test(n)), `landing sin skills utiles: ${landing.join(", ")}`);
});
