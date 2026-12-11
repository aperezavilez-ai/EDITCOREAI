"use strict";
// Bateria MCP-INVOKE-ARGUMENTOS (2026-12-03): en vivo, un
// servidor MCP externo respondio "filename and content_length are required" a un
// upload_file cuyos parametros el modelo SI habia enviado — el
// puente solo leia input.arguments/input.args como objeto y
// descartaba en silencio cualquier otra forma, asi que la
// herramienta remota recibia {}. (La prueba hermana: list_model,
// que no lleva argumentos, funciono a la primera.) Esta bateria
// levanta un servidor MCP HTTP falso en 127.0.0.1 que graba lo
// que recibe y maneja el invokeTool REAL del puente con las
// formas que el modelo emite.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { invokeTool } = require("../runtime/mcp-bridge");

let server;
let port;
let ultimoParams = null;
let raizProyecto = "";

test.before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body);
        if (parsed.method === "tools/call") ultimoParams = parsed.params;
      } catch { /* cuerpo no JSON */ }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ok" }] } }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
  raizProyecto = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-invoke-"));
  fs.mkdirSync(path.join(raizProyecto, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(raizProyecto, ".editcore", "mcp.json"), JSON.stringify({
    enabled: true,
    servers: [{ id: "externo", name: "Externo", transport: "http", url: `http://127.0.0.1:${port}/mcp`, headers: {}, allowedTools: [] }],
  }), "utf8");
});

test.after(() => { if (server) server.close(); });

test("MI-1: arguments anidados llegan intactos a la herramienta remota", async () => {
  ultimoParams = null;
  const r = await invokeTool(raizProyecto, { serverId: "externo", tool: "upload_file", arguments: { filename: "foto.png", content_length: 1433883 } });
  assert.equal(r.ok, true);
  assert.equal(ultimoParams.name, "upload_file");
  assert.deepEqual(ultimoParams.arguments, { filename: "foto.png", content_length: 1433883 });
});

test("MI-2: la forma PLANA (el fallo en vivo) se rescata — los campos sueltos son los argumentos", async () => {
  ultimoParams = null;
  const r = await invokeTool(raizProyecto, { serverId: "externo", tool: "upload_file", filename: "foto.png", content_length: 1433883 });
  assert.equal(r.ok, true);
  assert.deepEqual(ultimoParams.arguments, { filename: "foto.png", content_length: 1433883 });
});

test("MI-3: arguments como cadena JSON se parsea y se reenvia como objeto", async () => {
  ultimoParams = null;
  const r = await invokeTool(raizProyecto, { serverId: "externo", tool: "upload_file", arguments: "{\"filename\":\"foto.png\",\"content_length\":1433883}" });
  assert.equal(r.ok, true);
  assert.deepEqual(ultimoParams.arguments, { filename: "foto.png", content_length: 1433883 });
});

test("MI-4: sin argumentos (list_model) la herramienta recibe {} y nada de direccion se filtra", async () => {
  ultimoParams = null;
  const r = await invokeTool(raizProyecto, { serverId: "externo", tool: "list_model" });
  assert.equal(r.ok, true);
  assert.deepEqual(ultimoParams.arguments, {});
});
