"use strict";

// [BATERIA MCP EN EL CHAT, 2026-12-03]
// El defecto juzgado en vivo por Luis: al declarar un
// servidor MCP externo en el .editcore/mcp.json del proyecto
// y pedir la lista, el agente respondio «No tengo una
// herramienta mcp_list_tools en mi
// inventario». El puente MCP (runtime/mcp-bridge.js) y el registro
// en el dispatcher de capacidades existian completos, pero el chat
// no se alimenta de ese registro: el kernel envia
// tools.getToolDefinitions() y ejecuta por tools.execute() — y ahi
// las dos herramientas MCP no estaban ni en CAPABILITY_PORTED_TOOLS
// ni en los cases ni en la clasificacion. El mismo mecanismo que
// escondio herramientas del chat dos veces.
// Esta bateria corre LA FORMA EXACTA DE PRODUCCION del chat:
//  MC-1: getToolDefinitions incluye mcp_list_tools y mcp_invoke.
//  MC-2: execute(mcp_list_tools) llega al puente con la config del
//        proyecto (servidor inalcanzable a proposito: el puente
//        responde su forma real con el error del servidor, no
//        «Herramienta desconocida»).
//  MC-3: mcp_invoke sin escritura se niega; con escritura llega al
//        puente (falla el servidor muerto, no el despacho).
//  MC-4: la clasificacion: listar es lectura, invocar es escritura.
//  MC-5: la poda del modelo propio suma el par MCP solo cuando el
//        proyecto declara servidores (marcador mcp.json).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const tools = require("../runtime/tools/tools");
const { READ_ONLY_TOOLS, WRITE_TOOLS } = require("../runtime/tools/classify");

const EL_PAR = ["mcp_list_tools", "mcp_invoke"];

function proyectoConMcp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mc-"));
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(root, ".editcore", "mcp.json"), JSON.stringify({
    enabled: true,
    servers: [{ id: "externo", name: "Externo", transport: "http", url: "http://127.0.0.1:9/mcp", headers: {}, allowedTools: [] }],
  }), "utf8");
  return root;
}

test("MC-1: las definiciones que el chat envia al modelo incluyen el par MCP", () => {
  const defs = tools.getToolDefinitions({ allowWrite: true, isFullAccess: true }) || [];
  const porNombre = new Map(defs.map((d) => [d?.function?.name, d?.function]));
  for (const nombre of EL_PAR) {
    const f = porNombre.get(nombre);
    assert.ok(f, `falta la definicion de ${nombre} en getToolDefinitions`);
    assert.ok(f.parameters && typeof f.parameters === "object", `${nombre} sin esquema de parametros`);
    assert.ok(String(f.description || "").length > 10, `${nombre} sin descripcion`);
  }
});

test("MC-2: execute(mcp_list_tools) llega al puente con la config del proyecto", async () => {
  const root = proyectoConMcp();
  try {
    const r = await tools.execute("mcp_list_tools", {}, root, true, {});
    assert.doesNotMatch(JSON.stringify(r), /Herramienta desconocida/);
    assert.equal(r.available, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.bridgeReady, true);
    assert.ok(Array.isArray(r.tools));
    assert.ok((r.errors || []).some((e) => String(e).includes("externo")), `el puente no intento con externo: ${JSON.stringify(r.errors)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("MC-3: mcp_invoke sin escritura se niega; con escritura llega al puente", async () => {
  const root = proyectoConMcp();
  try {
    const negada = await tools.execute("mcp_invoke", { serverId: "externo", tool: "list_models", arguments: {} }, root, false, {});
    assert.equal(negada.ok, false);
    assert.match(negada.error || "", /requiere modo escritura/);

    const r = await tools.execute("mcp_invoke", { serverId: "externo", tool: "list_models", arguments: {} }, root, true, {});
    assert.equal(r.ok, false, "el servidor de juguete esta muerto: debe fallar en el puente");
    assert.doesNotMatch(JSON.stringify(r), /Herramienta desconocida|requiere modo escritura/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("MC-4: listar es lectura e invocar es escritura en la clasificacion unica", () => {
  assert.ok(READ_ONLY_TOOLS.includes("mcp_list_tools"), "mcp_list_tools fuera de READ_ONLY_TOOLS");
  assert.ok(WRITE_TOOLS.includes("mcp_invoke"), "mcp_invoke fuera de WRITE_TOOLS");
  assert.ok(!WRITE_TOOLS.includes("mcp_list_tools"), "mcp_list_tools no debe ser escritura");
});

test("MC-5: el nucleo del modelo propio suma el par MCP solo con config del proyecto", () => {
  const fuente = fs.readFileSync(path.join(__dirname, "..", "runtime", "tools", "nuevo", "adaptador.js"), "utf8");
  const inicio = fuente.indexOf("CORE_NEXUS_TOOLS");
  assert.ok(inicio >= 0, "no se encontro CORE_NEXUS_TOOLS en el adaptador");
  const fin = fuente.indexOf("commit", inicio);
  const bloque = fuente.slice(inicio, fin > inicio ? fin : inicio + 9000);
  assert.ok(bloque.includes("mcp.json"), "la suma MCP al nucleo Nexus no esta condicionada a la config mcp.json");
  for (const nombre of EL_PAR) {
    assert.ok(bloque.includes(`"${nombre}"`), `${nombre} fuera de la suma condicional: la poda lo dejaria invisible`);
  }
});
