// Bateria de SEEDANCE EN EDITCOREAI (2026-12-01).
// generate_video gana el proveedor BytePlus ModelArk (Seedance):
// la ruta oficial y la mas economica (~0.02 USD/s a 720p en el
// modelo Pro Fast). La bateria corre contra un servidor local que
// simula la API de tareas de ModelArk — crear tarea, consultar
// hasta succeeded, descargar el MP4 — sin gastar un centavo.
//  S-1: con llave y config byteplus, el video se genera por la
//       API de tareas y queda guardado en public/assets.
//  S-2: sin llave, la herramienta declara y se detiene: no sale
//       ninguna peticion al servidor y no se simula video.
//  S-3: si BytePlus marca la tarea como failed, el resultado es
//       un fallo declarado con el detalle, nunca un asset falso.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const { generateVideo } = require("../runtime/image-gen");

function proyectoConConfig(config) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "seedance-"));
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(root, ".editcore", "video-gen.json"), JSON.stringify(config));
  return root;
}

// Servidor que imita ModelArk: POST crea la tarea, el primer GET
// dice running y el segundo succeeded con video_url al propio
// servidor; /video.mp4 sirve bytes. modo "failed" marca failed.
async function servidorModelArk(modo) {
  const state = { peticiones: 0, gets: 0, ultimoBody: null, ultimaAuth: "" };
  const server = http.createServer((req, res) => {
    state.peticiones += 1;
    if (req.method === "POST" && req.url === "/contents/generations/tasks") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.ultimoBody = JSON.parse(raw || "{}");
        state.ultimaAuth = req.headers.authorization || "";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "cgt-test-123" }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/contents/generations/tasks/cgt-test-123") {
      state.gets += 1;
      res.writeHead(200, { "content-type": "application/json" });
      if (modo === "failed") {
        res.end(JSON.stringify({ id: "cgt-test-123", status: "failed", error: { message: "saldo insuficiente" } }));
      } else if (state.gets < 2) {
        res.end(JSON.stringify({ id: "cgt-test-123", status: "running" }));
      } else {
        res.end(JSON.stringify({ id: "cgt-test-123", status: "succeeded", content: { video_url: `http://127.0.0.1:${server.address().port}/video.mp4` } }));
      }
      return;
    }
    if (req.url === "/video.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.end(Buffer.from("MP4-FALSO-DE-PRUEBA"));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, state, base: `http://127.0.0.1:${server.address().port}` };
}

test("S-1: con llave, generate_video genera por Seedance y guarda el MP4", async (t) => {
  const { server, state, base } = await servidorModelArk("ok");
  t.after(() => server.close());
  const root = proyectoConConfig({ provider: "byteplus", baseUrl: base, apiKey: "llave-de-prueba" });
  const r = await generateVideo(root, { prompt: "un dron sobrevuela una ciudad al amanecer", duration: 5 });
  assert.equal(r.ok, true, `se esperaba ok:true y llego: ${JSON.stringify(r).slice(0, 300)}`);
  assert.equal(r.provider, "byteplus");
  assert.equal(r.model, "seedance-1-0-pro-fast-251015");
  assert.match(r.path, /^public\/assets\/.*\.mp4$/);
  const bytes = fs.readFileSync(path.join(root, r.path));
  assert.equal(bytes.toString(), "MP4-FALSO-DE-PRUEBA");
  assert.equal(state.ultimoBody.model, "seedance-1-0-pro-fast-251015");
  assert.equal(state.ultimoBody.content[0].text, "un dron sobrevuela una ciudad al amanecer");
  assert.equal(state.ultimoBody.resolution, "720p");
  assert.equal(state.ultimaAuth, "Bearer llave-de-prueba");
});

test("S-2: sin llave, declara y se detiene sin tocar la red", async (t) => {
  const { server, state, base } = await servidorModelArk("ok");
  t.after(() => server.close());
  const root = proyectoConConfig({ provider: "byteplus", baseUrl: base, apiKey: "" });
  const r = await generateVideo(root, { prompt: "cualquier cosa" });
  assert.equal(r.ok, false);
  assert.match(r.message, /falta la llave/);
  assert.equal(state.peticiones, 0, "sin llave no debio salir ninguna peticion");
});

test("S-3: tarea failed de BytePlus = fallo declarado, sin asset", async (t) => {
  const { server, base } = await servidorModelArk("failed");
  t.after(() => server.close());
  // Desde 2026-12-02 «seadance» a secas nombra la API oficial de
  // seadance.io; la ruta ModelArk se pide como «byteplus».
  const root = proyectoConConfig({ provider: "byteplus", baseUrl: base, apiKey: "llave-de-prueba" });
  const r = await generateVideo(root, { prompt: "cualquier cosa" });
  assert.equal(r.ok, false);
  assert.match(r.message, /saldo insuficiente/);
  assert.ok(!r.path, "un fallo no debe entregar ruta de asset");
});
