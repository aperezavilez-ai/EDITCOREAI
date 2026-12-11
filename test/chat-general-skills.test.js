// Bateria del CHAT GENERAL y el BOTON SKILLS (2026-12-04,
// pedido de Luis): la puerta «+ General» en la barra de
// chats, el boton Skills que sustituye al «Editar» muerto
// de la barra del chat, la skill fijada que manda en el
// prompt, y el IPC del catalogo.
//
// ENMIENDA 2026-12-10 (al cien): el 2026-12-07 el propio
// Luis ordeno sacar el boton Skills y su panel de la
// superficie (commit c23f234: «El boton Skills y su panel
// salen de la superficie por orden de Luis (el motor y el
// matching automatico quedan intactos)»). Esa orden es
// POSTERIOR a esta bateria y manda sobre ella: SG-3 y SG-4
// congelan ahora el contrato vigente — puerta + General
// presente, Editar muerto fuera, boton/panel Skills FUERA
// de la superficie, y el motor (fijada en la corrida,
// aplicarSkillFijada en main, puente del catalogo) intacto.
// Si Luis ordena devolver el boton, estas dos aserciones
// se invierten de nuevo; mientras tanto, resucitar la
// superficie por una bateria vieja seria desobedecer su
// ultima orden.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(raiz, f), "utf8");
const eng = require("../runtime/skills-engine.js");

test("SG-1: aplicarSkillFijada pone la fijada primera, sin duplicar", () => {
  const todas = eng.listAllSkills({ projectRoot: "", userDataPath: "" });
  const base = eng.matchSkillsForPrompt("quiero mejorar un prompt para generar una imagen", todas);
  const con = eng.aplicarSkillFijada(base, todas, "prompt-master");
  assert.equal(con[0].name, "prompt-master");
  assert.equal(new Set(con.map((s) => s.name)).size, con.length);
  const yaEstaba = eng.aplicarSkillFijada(base, todas, base[0].name);
  assert.equal(yaEstaba[0].name, base[0].name);
  assert.equal(yaEstaba.length, base.length);
  assert.deepEqual(eng.aplicarSkillFijada(base, todas, ""), base);
  assert.deepEqual(eng.aplicarSkillFijada(base, todas, "no-existe-esta-skill"), base);
});

test("SG-2: la skill fijada llega al prompt ensamblado", () => {
  const todas = eng.listAllSkills({ projectRoot: "", userDataPath: "" });
  const matched = eng.aplicarSkillFijada(eng.matchSkillsForPrompt("hola, buenos dias", todas), todas, "last30days");
  const prompt = eng.assembleSkillsSystemPrompt(matched);
  assert.ok(prompt.includes("last30days"), "la fijada no llego al prompt");
});

test("SG-3: la superficie trae la puerta y el boton; el Editar muerto salio del chat", () => {
  const html = leer("index.html");
  assert.ok(html.includes('id="chatGeneralBtn"'), "falta la puerta + General");
  // Fuera por orden de Luis del 2026-12-07 (c23f234); ver la enmienda arriba.
  assert.ok(!html.includes('id="skillsBtnChat"'), "el boton Skills volvio a la barra (salio por orden de Luis, c23f234)");
  assert.ok(!html.includes('id="skillsPanelChat"'), "el panel de skills volvio a la superficie (salio por orden de Luis, c23f234)");
  assert.ok(!html.includes("visualEditBtnChat"), "el Editar duplicado sigue en la barra del chat");
  assert.ok(html.includes('id="visualEditBtn"'), "la edicion visual perdio su boton en la vista previa");
  const renderer = leer("renderer.js");
  assert.ok(!renderer.includes("visualEditBtnChat"), "el renderer aun escucha el boton muerto");
});

test("SG-5: sin proyecto, el puente MCP resuelve la config GLOBAL (servidor global en todo chat)", () => {
  const os = require("node:os");
  const bridge = require("../runtime/mcp-bridge.js");
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "ec-sg5-"));
  fs.writeFileSync(path.join(userData, "mcp.json"), JSON.stringify({
    enabled: true,
    servers: [{ id: "externo", name: "Externo", transport: "http", url: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer x" }, allowedTools: [] }],
  }), "utf8");
  const res = bridge.listConfiguredServers("", { userDataPath: userData });
  assert.equal(res.scope, "global");
  assert.equal(res.available, true);
  assert.ok(res.servers.some((s) => s.id === "externo" && s.runnable === true), "el servidor externo global no resolvio como invocable");
  // Y la compuerta Nexus conoce la rama global (misma forma
  // que MC-5 usa para la rama del proyecto).
  const fuente = leer("runtime/tools/nuevo/adaptador.js");
  assert.ok(fuente.includes("EditCoreAI\", \"mcp.json\"") || fuente.includes("EditCoreAI', 'mcp.json'") || fuente.includes('"EditCoreAI", "mcp.json"'), "la compuerta no conoce la config global");
  assert.ok(fuente.includes("cfg.servers.length > 0") || fuente.includes("servers.length"), "la compuerta no exige servidores en la config global");
});

test("SG-4: el cableado completo de la puerta, la fijada y el catalogo", () => {
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes('$("chatGeneralBtn")?.addEventListener'), "la puerta no esta escuchada");
  assert.ok(renderer.includes("agregarChatGeneral()"), "la puerta no pasa por agregarChatGeneral");
  assert.ok(renderer.includes("skillFijada: (activeChat(project)?.skillFijada"), "la corrida no declara la skill fijada");
  // El panel que pedia el catalogo salio con el boton (orden de Luis,
  // c23f234); el puente editcoreSkills sigue expuesto en preload (SG-6)
  // y el renderer no debe referenciar el panel retirado.
  assert.ok(!renderer.includes("skillsPanelChat"), "el renderer aun referencia el panel Skills retirado (c23f234)");
  const main = leer("main.js");
  assert.ok(main.includes("skillsEngine.aplicarSkillFijada("), "main no aplica la fijada al ensamblar");
  assert.ok(main.includes("input?.skillFijada"), "main no lee la fijada de la corrida");
  const preload = leer("preload.js");
  assert.ok(preload.includes('exposeInMainWorld("editcoreSkills"'), "preload no expone el puente de skills");
});

test("SG-7: cada chat general nace numerado y visible («General N»)", () => {
  // Si todos los chats generales se llamaran «Chat 1» con el
  // mismo saludo, abrir uno nuevo pareceria que el boton
  // + General no hace nada (juicio en vivo del 2026-12-04).
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes("numeroGeneral"), "el chat general no calcula su numero");
  assert.ok(renderer.includes("`General ${numeroGeneral}`"), "el chat general no nace titulado «General N»");
});

test("SG-8: + General dentro de un general agrega PESTANA hermana, no otro registro", () => {
  // Juicio en vivo: el numero cambiaba «en la misma pestana
  // del mismo chat» porque cada general era un proyecto de
  // un solo chat y la barra solo pinta el proyecto activo.
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes("function agregarChatGeneral()"), "no existe agregarChatGeneral");
  const cuerpo = renderer.slice(renderer.indexOf("function agregarChatGeneral()"), renderer.indexOf("function createNewChatThread()"));
  assert.ok(cuerpo.includes("project.chats.unshift(chat)"), "el general no se agrega como pestana del mismo registro");
  assert.ok(cuerpo.includes("createProjectlessChatThread()"), "desde un proyecto con carpeta no nace el primer general");
});

test("SG-9: un solo boton de chat nuevo — el «+» es sensible al contexto", () => {
  // Observacion de Luis: para que otro boton si el «+» ya
  // hacia «eso mismo». El «+» amarraba el chat nuevo al
  // primer proyecto con carpeta; ahora delega al general
  // cuando el activo es sin proyecto, y «+ General» solo
  // se muestra dentro de un proyecto.
  const renderer = leer("renderer.js");
  const cuerpo = renderer.slice(renderer.indexOf("function createNewChatThread()"), renderer.indexOf("function createNewChatThread()") + 700);
  assert.ok(cuerpo.includes("if (activo && !activo.projectRoot) return agregarChatGeneral();"), "el «+» no delega al general en contexto sin proyecto");
  assert.ok(renderer.includes('btnGeneral.hidden = Boolean(p && !p.projectRoot)'), "«+ General» no se oculta dentro de un general");
  // La clase fija display:inline-flex, que gana al
  // [hidden] del navegador: sin la regla CSS el boton
  // jamas se ocultaba en vivo aunque el JS lo marcara.
  const css = leer("styles.css");
  assert.ok(css.includes(".chat-tab-general[hidden]"), "falta la regla CSS que hace mandar al atributo hidden");
});

test("SG-6: ningun puente del preload se expone dos veces (el duplicado que tumbo la app)", () => {
  // [DEFECTO EN VIVO 2026-12-04] Exponer «editcoreSkills»
  // por segunda vez lanzo en el preload y corto TODOS los
  // puentes posteriores: la app pintaba pero ningun boton
  // respondia, ni el de entrar con Google. El propio
  // archivo lo advierte: un solo bloque por namespace.
  const preload = leer("preload.js");
  const nombres = [...preload.matchAll(/exposeInMainWorld\("([^"]+)"/g)].map((m) => m[1]);
  const vistos = new Set();
  const duplicados = [];
  for (const n of nombres) { if (vistos.has(n)) duplicados.push(n); vistos.add(n); }
  assert.deepEqual(duplicados, [], `puentes duplicados en preload: ${duplicados.join(", ")}`);
  const main = leer("main.js");
  const canales = [...main.matchAll(/ipcMain\.handle\("skills:list"/g)];
  assert.equal(canales.length, 1, "skills:list debe registrarse una sola vez en main");
});
