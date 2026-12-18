"use strict";

// [CONECTORES MCP — PANEL] Bateria del punto completo, en una sola
// lista (regla de Luis 2026-12-16: enumerar TODOS los casos antes
// de entregar; su prueba confirma, no descubre):
//  1. El catalogo es integro: ids unicos, transportes validos,
//     comandos stdio dentro de la lista segura y URLs https.
//  2. El registro GLOBAL (userData/mcp.json) hace la ida y vuelta
//     completa: registrar -> listar -> desactivar -> activar -> quitar.
//  3. Un servidor desactivado NO ofrece herramientas al agente y
//     mcp_invoke lo rechaza declarando el motivo.
//  4. Un servidor activo SI ofrece sus herramientas en vivo y el
//     agente las invoca (servidor echo real por stdio).
//  5. El estado del panel jamas expone las llaves (env/headers):
//     solo declara si el servidor tiene llaves guardadas.
//  6. El registro por proyecto de siempre no cambio de comportamiento.
//  7. El panel esta cableado: seccion en index.html, logica en
//     renderer.js, puentes en preload.js y handlers en main.js.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { MCP_CATALOG } = require("../runtime/mcp-catalog");
const {
  registerGlobalMcpServer,
  removeGlobalMcpServer,
  setGlobalMcpServerEnabled,
  listGlobalMcpServers,
  registerMcpServer,
  readProjectMcp,
} = require("../runtime/mcp-registry");
const { listTools, invokeTool, closeSessionsForProject } = require("../runtime/mcp-bridge");

const ECHO = path.join(__dirname, "fixtures", "mcp-echo-server.js");

function dirTemporal() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ec-mcp-panel-"));
}

test("1. catalogo integro: ids unicos y entradas ejecutables", () => {
  assert.ok(MCP_CATALOG.length >= 5, "el catalogo trae al menos 5 conectores");
  const ids = new Set();
  for (const e of MCP_CATALOG) {
    assert.ok(e.id && !ids.has(e.id), `id unico: ${e.id}`);
    ids.add(e.id);
    assert.ok(e.name && e.description && e.category, `${e.id}: nombre, descripcion y categoria`);
    if (e.transport === "stdio") {
      assert.ok(["node", "npx", "npm"].includes(e.command), `${e.id}: comando dentro de la lista segura`);
      assert.ok(Array.isArray(e.args) && e.args.length >= 2, `${e.id}: paquete declarado en los argumentos`);
    } else {
      assert.equal(e.transport, "http", `${e.id}: transporte remoto soportado`);
      assert.match(e.url, /^https:\/\//, `${e.id}: URL https`);
    }
    for (const n of e.needs || []) {
      assert.ok(["arg", "env", "header"].includes(n.kind), `${e.id}: tipo de dato pedido valido (${n.kind})`);
      assert.ok(n.key && n.label, `${e.id}: dato pedido con clave y etiqueta`);
    }
    assert.ok(e.icon, `${e.id}: trae logo`);
    assert.ok(["marca", "glifo"].includes(e.icon.tipo), `${e.id}: tipo de logo valido`);
    assert.ok(/^#[0-9a-fA-F]{6}$/.test(e.icon.color) || e.icon.color === "currentColor", `${e.id}: color de marca en hex o currentColor (marcas monocromas que siguen el tema)`);
    const cuerpo = e.icon.tipo === "marca" ? e.icon.path : e.icon.cuerpo;
    assert.ok(typeof cuerpo === "string" && cuerpo.length >= 100, `${e.id}: trazo del logo completo`);
    if (e.icon.tipo === "marca") {
      assert.match(cuerpo, /^[Mm]/, `${e.id}: el path de la marca empieza como un path SVG`);
    }
  }
});

test("2. registro global: ida y vuelta completa en userData/mcp.json", () => {
  const dir = dirTemporal();
  const entrada = registerGlobalMcpServer(dir, {
    id: "eco-prueba",
    name: "Eco Prueba",
    transport: "stdio",
    command: "node",
    args: [ECHO],
  });
  assert.equal(entrada.id, "eco-prueba");
  assert.ok(fs.existsSync(path.join(dir, "mcp.json")), "la config global se escribio");

  let estado = listGlobalMcpServers(dir);
  assert.equal(estado.servers.length, 1);
  assert.equal(estado.servers[0].runnable, true, "node + fixture = ejecutable");
  assert.equal(estado.servers[0].disabled, false);

  const apagado = setGlobalMcpServerEnabled(dir, "eco-prueba", false);
  assert.equal(apagado.enabled, false);
  estado = listGlobalMcpServers(dir);
  assert.equal(estado.servers[0].disabled, true);
  assert.equal(estado.servers[0].runnable, false, "desactivado no es ejecutable");

  setGlobalMcpServerEnabled(dir, "eco-prueba", true);
  estado = listGlobalMcpServers(dir);
  assert.equal(estado.servers[0].runnable, true);

  const quitado = removeGlobalMcpServer(dir, "eco-prueba");
  assert.equal(quitado.remaining, 0);
  assert.equal(listGlobalMcpServers(dir).servers.length, 0);
});

test("3 y 4. desactivado no ofrece tools ni invoca; activo si, en vivo", async () => {
  const dir = dirTemporal();
  registerGlobalMcpServer(dir, {
    id: "eco-vivo",
    name: "Eco Vivo",
    transport: "stdio",
    command: "node",
    args: [ECHO],
  });
  const opciones = { userDataPath: dir, scope: "global" };

  let listado = await listTools("", opciones);
  const vivas = listado.tools.filter((t) => t.serverId === "eco-vivo" && t.live);
  assert.equal(vivas.length, 1, "el servidor activo ofrece su tool en vivo");
  assert.equal(vivas[0].name, "echo");

  const invocada = await invokeTool("", { serverId: "eco-vivo", tool: "echo", arguments: { text: "hola" } }, opciones);
  assert.equal(invocada.ok, true, "la invocacion en vivo funciona");
  assert.match(JSON.stringify(invocada.result), /echo:hola/);

  setGlobalMcpServerEnabled(dir, "eco-vivo", false);
  listado = await listTools("", opciones);
  assert.equal(
    listado.tools.filter((t) => t.serverId === "eco-vivo").length,
    0,
    "desactivado no ofrece ninguna tool al agente",
  );
  const rechazada = await invokeTool("", { serverId: "eco-vivo", tool: "echo", arguments: { text: "x" } }, opciones);
  assert.equal(rechazada.ok, false);
  assert.match(rechazada.message, /desactivado/i);

  closeSessionsForProject("");
});

test("5. el estado del panel no expone llaves, solo declara que existen", () => {
  const dir = dirTemporal();
  registerGlobalMcpServer(dir, {
    id: "con-llave",
    name: "Con Llave",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-brave-search"],
    env: { BRAVE_API_KEY: "BSA-secreto-de-prueba" },
  });
  const estado = listGlobalMcpServers(dir);
  assert.equal(estado.servers[0].hasSecrets, true);
  assert.ok(!JSON.stringify(estado).includes("BSA-secreto-de-prueba"), "la llave jamas viaja en el estado");
  assert.ok(!("env" in estado.servers[0]) && !("headers" in estado.servers[0]), "sin env ni headers en la salida");
});

test("6. el registro por proyecto conserva su comportamiento", () => {
  const proyecto = dirTemporal();
  const entrada = registerMcpServer(proyecto, {
    name: "Eco Proyecto",
    transport: "stdio",
    command: "node",
    args: [ECHO],
  });
  assert.equal(entrada.id, "eco-proyecto");
  const config = readProjectMcp(proyecto);
  assert.equal(config.servers.length, 1);
  assert.equal(config.servers[0].command, "node");
});

test("7. el panel esta cableado en las cuatro superficies", () => {
  const raiz = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const renderer = fs.readFileSync(path.join(raiz, "renderer.js"), "utf8");
  const preload = fs.readFileSync(path.join(raiz, "preload.js"), "utf8");
  const main = fs.readFileSync(path.join(raiz, "main.js"), "utf8");
  assert.match(html, /id="mcpPanelSection"/, "seccion MCP en el modal de Conexiones");
  assert.match(html, /id="mcpCatalogList"/, "rejilla del catalogo");
  assert.match(html, /id="mcpConnectedList"/, "lista de conectores propios");
  assert.match(renderer, /function renderMcpPanel/, "logica del panel en el renderer");
  assert.match(renderer, /renderMcpPanel\(\)\.catch/, "el panel se pinta al abrir Conexiones");
  for (const puente of ["mcpCatalog", "mcpGlobalStatus", "mcpGlobalRegister", "mcpGlobalRemove", "mcpGlobalSetEnabled"]) {
    assert.ok(preload.includes(puente), `puente preload: ${puente}`);
  }
  for (const handler of ["mcp:catalog", "mcp:global-status", "mcp:global-register", "mcp:global-remove", "mcp:global-set-enabled"]) {
    assert.ok(main.includes(`"${handler}"`), `handler IPC: ${handler}`);
  }
});

test("8. logos visibles y clic en el logo abre el recuadro de conexion", () => {
  const raiz = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const renderer = fs.readFileSync(path.join(raiz, "renderer.js"), "utf8");
  assert.match(html, /id="mcpConnectDialog"/, "existe el recuadro de conexion");
  assert.match(html, /id="mcpConnectConfirmBtn"/, "el recuadro tiene su boton Conectar");
  assert.match(renderer, /function mcpLogoHtml/, "el renderer pinta los logos");
  assert.match(renderer, /function abrirMcpConnect/, "el renderer abre el recuadro por conector");
  assert.match(renderer, /data-mcp-open/, "las tarjetas del catalogo abren el recuadro al clic");
  assert.match(renderer, /mcpConnectNeeds/, "los datos pedidos viven en el recuadro, no en la tarjeta");
});

test("9. segunda oleada del catalogo: paquetes verificados en npm", () => {
  const { MCP_CATALOG } = require("../runtime/mcp-catalog");
  assert.ok(MCP_CATALOG.length >= 16, `catalogo amplio (lleva ${MCP_CATALOG.length})`);
  for (const id of ["playwright", "puppeteer", "firecrawl", "exa", "google-maps", "context7", "gitlab", "slack", "postgres", "redis", "everything"]) {
    const e = MCP_CATALOG.find((x) => x.id === id);
    assert.ok(e, `esta en el catalogo: ${id}`);
    assert.equal(e.transport, "stdio", `${id}: stdio por npx`);
    assert.ok(e.args.some((a) => a.includes("@") || a.includes("mcp")), `${id}: su paquete va en los argumentos`);
  }
});

test("10. tercera oleada: 34 conectores en 7 categorias", () => {
  const { MCP_CATALOG } = require("../runtime/mcp-catalog");
  assert.ok(MCP_CATALOG.length >= 34, `catalogo amplio (lleva ${MCP_CATALOG.length})`);
  const categorias = new Set(MCP_CATALOG.map((e) => e.category));
  for (const cat of ["Productividad", "Web", "Desarrollo", "Comunicación", "Datos", "Negocios", "Diseño"]) {
    assert.ok(categorias.has(cat), `categoria presente: ${cat}`);
  }
  for (const id of ["stripe", "paypal", "shopify-dev", "hubspot", "supabase-mcp", "mongodb", "mysql", "notion", "airtable", "todoist", "obsidian", "perplexity", "everart", "figma", "cloudflare", "kubernetes", "azure", "twilio"]) {
    const e = MCP_CATALOG.find((x) => x.id === id);
    assert.ok(e, `esta en el catalogo: ${id}`);
    assert.equal(e.transport, "stdio", `${id}: stdio por npx`);
  }
  const stripe = MCP_CATALOG.find((x) => x.id === "stripe");
  assert.ok(stripe.needs.some((n) => n.kind === "arg" && n.prefix === "--api-key="), "Stripe pide su llave como argumento con prefijo");
});

test("11. filas compactas: conectado es un boton de estado y el detalle vive en el recuadro", () => {
  const raiz = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const renderer = fs.readFileSync(path.join(raiz, "renderer.js"), "utf8");
  assert.match(html, /id="mcpManageBlock"/, "el recuadro tiene su bloque de administrar");
  assert.match(html, /id="mcpManageToggleBtn"/, "administrar incluye Activar/Desactivar");
  assert.match(html, /id="mcpManageRemoveBtn"/, "administrar incluye Quitar");
  assert.match(renderer, /function abrirMcpManage/, "el renderer abre el modo administrar");
  assert.match(renderer, /data-mcp-manage/, "las filas conectadas abren el recuadro de administrar");
  assert.match(renderer, />Conectado</, "la fila conectada muestra el boton de estado Conectado");
  assert.match(renderer, /n\.prefix/, "los datos de tipo argumento honran su prefijo (--api-key=, --access-token=)");
  assert.match(renderer, /categorias\.map/, "el catalogo se pinta agrupado por categoria");
});
