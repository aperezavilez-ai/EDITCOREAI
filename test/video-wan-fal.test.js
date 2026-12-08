// Bateria del CAMBIO DE MOTOR DE VIDEO (2026-12-01).
// Luis ordeno cambiar Seedance de inmediato: bloqueo una escena
// sugerida fuerte de su guion (drama, sin nada explicito). El
// motor por defecto pasa a ser Wan 2.5 via fal.ai, probado aqui
// contra un servidor local que simula la API de cola de fal:
//  W-1: con llave, el video se genera por la cola de fal y el
//       MP4 queda en el proyecto y en la Biblioteca.
//  W-2: sin llave, declara y se detiene sin tocar la red.
//  W-3: un rechazo del proveedor (422, p. ej. moderacion) llega
//       como fallo declarado con su detalle, jamas como exito.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const { generateVideo } = require("../runtime/image-gen");
const biblioteca = require("../runtime/video-library");

async function servidorFal(modo) {
  const state = { peticiones: 0, estados: 0, ultimoBody: null, ultimaAuth: "" };
  const server = http.createServer((req, res) => {
    state.peticiones += 1;
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.ultimoBody = JSON.parse(raw || "{}");
        state.ultimaAuth = req.headers.authorization || "";
        if (modo === "rechazo") {
          res.writeHead(422, { "content-type": "application/json" });
          res.end(JSON.stringify({ detail: "content_policy: el prompt fue rechazado" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          request_id: "req-123",
          status_url: `http://127.0.0.1:${puerto}/status`,
          response_url: `http://127.0.0.1:${puerto}/response`,
        }));
      });
      return;
    }
    if (req.url === "/status") {
      state.estados += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: state.estados < 2 ? "IN_PROGRESS" : "COMPLETED" }));
      return;
    }
    if (req.url === "/response") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ video: { url: `http://127.0.0.1:${puerto}/v.mp4` } }));
      return;
    }
    if (req.url === "/v.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.end(Buffer.from("MP4-FALSO-WAN"));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, state, base: `http://127.0.0.1:${server.address().port}` };
}

function proyectoConConfig(config) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wan-"));
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(root, ".editcore", "video-gen.json"), JSON.stringify(config));
  return root;
}

test("W-1: con llave, Wan genera por fal y el MP4 aterriza en proyecto y Biblioteca", async (t) => {
  const { server, state, base } = await servidorFal("ok");
  t.after(() => server.close());
  const proyecto = proyectoConConfig({ provider: "fal", baseUrl: base, apiKey: "llave-fal" });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wan-lib-"));
  const anterior = process.env.EDITCORE_VIDEO_LIBRARY_DIR;
  process.env.EDITCORE_VIDEO_LIBRARY_DIR = path.join(tmp, "Videos");
  try {
    const r = await generateVideo(proyecto, { prompt: "una mujer espera angustiada en la sala de un hospital", duration: 5 });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.provider, "fal");
    assert.equal(r.model, "fal-ai/wan-25-preview/text-to-video");
    assert.equal(fs.readFileSync(path.join(proyecto, r.path)).toString(), "MP4-FALSO-WAN");
    assert.equal(state.ultimoBody.prompt, "una mujer espera angustiada en la sala de un hospital");
    assert.equal(state.ultimoBody.resolution, "720p");
    assert.equal(state.ultimoBody.duration, "5");
    assert.equal(state.ultimaAuth, "Key llave-fal");
    assert.ok(r.biblioteca && fs.existsSync(path.join(tmp, "Videos", r.biblioteca.archivo)), "el clip no llego a la Biblioteca");
    assert.equal(biblioteca.listarVideos(path.join(tmp, "Videos")).length, 1);
  } finally {
    if (anterior === undefined) delete process.env.EDITCORE_VIDEO_LIBRARY_DIR;
    else process.env.EDITCORE_VIDEO_LIBRARY_DIR = anterior;
  }
});

test("W-2: sin llave, declara y se detiene sin tocar la red", async (t) => {
  const { server, state, base } = await servidorFal("ok");
  t.after(() => server.close());
  const proyecto = proyectoConConfig({ provider: "fal", baseUrl: base, apiKey: "" });
  const r = await generateVideo(proyecto, { prompt: "cualquier cosa" });
  assert.equal(r.ok, false);
  assert.match(r.message, /falta la llave/);
  assert.equal(state.peticiones, 0);
});

test("W-3: rechazo del proveedor = fallo declarado con su detalle", async (t) => {
  const { server, base } = await servidorFal("rechazo");
  t.after(() => server.close());
  const proyecto = proyectoConConfig({ provider: "fal", baseUrl: base, apiKey: "llave-fal" });
  const r = await generateVideo(proyecto, { prompt: "escena rechazada" });
  assert.equal(r.ok, false);
  assert.match(r.message, /content_policy/);
  assert.ok(!r.path, "un rechazo no debe entregar asset");
});
