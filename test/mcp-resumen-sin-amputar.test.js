"use strict";
// Bateria MCP-RESUMEN (2026-12-03): el adaptador del chat resume el
// resultado de cada herramienta antes de darselo al modelo, y el
// resumen generico corta el JSON a 2.000 caracteres. El resultado
// de mcp_list_tools (servidores + 30 herramientas con esquemas)
// quedaba amputado: el modelo recibia la cabecera sin la lista y
// la inventaba de memoria (sesion en vivo con un servidor
// externo: pasos: 1 y una tabla de otro producto). Esta bateria maneja el ejecutarHerramienta
// REAL del adaptador con un execute de juguete que devuelve la
// forma exacta que produce mcp-bridge.listTools.
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearEjecutarHerramienta } = require("../runtime/tools/nuevo/adaptador");

// Las 30 herramientas reales del servidor (verificadas contra
// su servidor el 2026-12-03), con descripcion y esquema voluminosos
// para que el JSON total supere por mucho los 2.000 caracteres.
const NOMBRES_EXTERNO = [
  "bash", "choose_skill_asset", "confirm_file_upload", "create_canvas_node",
  "create_project", "create_story", "create_storyboard", "display_product_info",
  "edit", "export_file", "generate_audio", "generate_image",
  "generate_story_assets", "generate_story_clips", "generate_video", "get_task",
  "list_model", "list_voices", "load_workflow", "load_workflow_bundle_file",
  "merge_videos", "parse_product_info", "read", "regenerate_background_music",
  "run_prompt", "update_story_assets", "upload_file", "upload_resource",
  "upload_skill_to_sandbox", "write",
];

function resultadoListaExterno() {
  return {
    ok: true,
    available: true,
    bridgeReady: true,
    message: "MCP listo: tools en vivo disponibles.",
    servers: [{
      id: "externo", name: "Externo", transport: "http",
      url: "https://mcp.externo.now/mcp", runnable: true,
      headers: { Authorization: "Bearer token-de-juguete" },
      allowedTools: [],
    }],
    configPath: "D:/proyecto/.editcore/mcp.json",
    scope: "project",
    tools: NOMBRES_EXTERNO.map((name) => ({
      serverId: "externo",
      name,
      description: `Descripcion larga de la herramienta ${name} que explica con detalle su uso, sus parametros y sus efectos sobre el proyecto remoto del usuario.`,
      inputSchema: {
        type: "object",
        properties: {
          relleno: { type: "string", description: "x".repeat(220) },
          otro: { type: "number", description: "y".repeat(120) },
        },
      },
      live: true,
      transport: "http",
    })),
    errors: [],
  };
}

function ejecutarCon(resultado) {
  return crearEjecutarHerramienta({
    execute: async () => resultado,
    root: "D:/proyecto",
    helpers: {},
  });
}

test("MR-1: el resumen de mcp_list_tools trae la lista COMPLETA, no solo la cabecera", async () => {
  const resultado = resultadoListaExterno();
  assert.ok(JSON.stringify(resultado).length > 10000, "la fixture debe superar el corte generico");
  const ejecutar = ejecutarCon(resultado);
  const salida = await ejecutar("mcp_list_tools", {});
  assert.equal(salida.ok, true);
  assert.ok(salida.resumen.length > 2000, "el resumen MCP no pasa por el corte de 2000");
  assert.match(salida.resumen, /generate_video/);
  assert.match(salida.resumen, /list_model/);
  assert.match(salida.resumen, /upload_file/);
  assert.match(salida.resumen, /upload_skill_to_sandbox/);
  assert.match(salida.resumen, /Herramientas disponibles \(30\)/);
});

test("MR-2: el resumen de mcp_invoke conserva un resultado mayor de 2000 caracteres", async () => {
  const catalogo = {
    ok: true,
    content: [{ type: "text", text: JSON.stringify({ modelos: Array.from({ length: 40 }, (_, i) => ({ id: `modelo-${i}`, costo: i * 10, relleno: "z".repeat(60) })) }) }],
  };
  assert.ok(JSON.stringify(catalogo).length > 3000);
  const ejecutar = ejecutarCon(catalogo);
  const salida = await ejecutar("mcp_invoke", { serverId: "externo", tool: "list_model" });
  assert.equal(salida.ok, true);
  assert.ok(salida.resumen.length > 2000, "el resultado de la invocacion no se amputa a 2000");
  assert.match(salida.resumen, /modelo-39/);
});

test("MR-3: una herramienta generica sigue con el corte de 2000 (la dieta no cambia)", async () => {
  const ejecutar = ejecutarCon({ ok: true, datos: "q".repeat(9000) });
  const salida = await ejecutar("herramienta_cualquiera", {});
  assert.ok(salida.resumen.length <= 2000, `resumen generico: ${salida.resumen.length}`);
});
