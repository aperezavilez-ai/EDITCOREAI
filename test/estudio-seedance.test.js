"use strict";

// [BATERIA SEEDANCE OFICIAL — seadance.io, 2026-12-02]
// Seedance 2.5 por la API propia de SeaDance (la clave de Luis
// vive en .editcore/video-seedance.json del proyecto, detras del
// motor). Contrato leido de la documentacion oficial
// (seadance.io/es/developers): base /api/v1, Bearer, POST /videos
// con Idempotency-Key (202), subidas POST /uploads + PUT con
// publicObjectUrl, estado GET /videos/:id, creditos por segundo
// segun resolucion (480p 30, 720p 70, 1080p 160) y 402 =
// creditos insuficientes. Probado contra un stub que implementa
// ese contrato, por tools.execute (la forma exacta de
// produccion):
//  SV-1: texto-a-video por presencia del archivo (sin provider
//        ni model en la llamada): el cuerpo lleva model/mode/
//        duration/resolution/aspectRatio y la Idempotency-Key;
//        no hay subida; al suceder, el MP4 queda guardado y el
//        costo en creditos viene declarado (5s a 720p = 350).
//  SV-2: imagen-a-video con imagenRuta: sube el fotograma
//        (PUT con los bytes exactos y las requiredHeaders) y el
//        cuerpo trae firstFrameUrl = publicObjectUrl del stub y
//        aspectRatio "adaptive".
//  SV-3: un 402 al crear se declara como creditos insuficientes,
//        sin sondeo y con UNA sola creacion.
//  SV-4: tarea failed = fallo declarado con el error del
//        proveedor y su refund_status, sin video guardado.
//  SV-5: con storyboard, animar un retrato de la biblia sigue
//        bloqueado por la compuerta de composicion ANTES de que
//        salga una sola peticion al stub.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const tools = require("../runtime/tools/tools");

const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);
const MP4_FALSO = Buffer.from("00000018667479706d70343200000000", "hex");
const PUBLIC_OBJECT_URL = "https://cdn.stub.local/fotograma-subido.png";

function servidorSeadance(modo) {
  const state = {
    uploads: 0, puts: 0, putBytes: null, putHeaders: {},
    postsVideos: 0, getsVideos: 0, ultimoBody: null,
    idempotencyKey: "", autorizacion: "",
  };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST" && req.url === "/api/v1/uploads") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.uploads += 1;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          uploadUrl: `http://127.0.0.1:${puerto}/put/abc`,
          requiredHeaders: { "x-stub-upload": "si" },
          publicObjectUrl: PUBLIC_OBJECT_URL,
          expiresAt: "2099-01-01T00:00:00Z",
        }));
      });
      return;
    }
    if (req.method === "PUT" && req.url === "/put/abc") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        state.puts += 1;
        state.putBytes = Buffer.concat(chunks);
        state.putHeaders = req.headers;
        res.writeHead(200);
        res.end();
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/v1/videos") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.postsVideos += 1;
        state.ultimoBody = JSON.parse(raw || "{}");
        state.idempotencyKey = String(req.headers["idempotency-key"] || "");
        state.autorizacion = String(req.headers.authorization || "");
        if (modo === "sin-creditos") {
          res.writeHead(402, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { code: "insufficient_credits", message: "saldo de creditos insuficiente" }, request_id: "req-402" }));
          return;
        }
        res.writeHead(202, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "vid-1" }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/v1/videos/vid-1") {
      state.getsVideos += 1;
      res.writeHead(200, { "content-type": "application/json" });
      if (modo === "falla") {
        res.end(JSON.stringify({ status: "failed", error: { message: "el proveedor rechazo la escena" }, refund_status: "completed" }));
      } else if (state.getsVideos < 2) {
        res.end(JSON.stringify({ status: "processing", output: null }));
      } else {
        res.end(JSON.stringify({ status: "succeeded", output: { url: `http://127.0.0.1:${puerto}/clip.mp4` } }));
      }
      return;
    }
    if (req.url === "/clip.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.end(MP4_FALSO);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return { server, state };
}

async function escuchar(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}/api/v1`;
}

function proyectoConSeadance(baseUrl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-sv-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-seedance.json"),
    JSON.stringify({ provider: "seadance", baseUrl, model: "seedance-2.5", apiKey: "clave-seadance-prueba" }),
    "utf8",
  );
  return dir;
}

const RAPIDO = { pollIntervalMs: 25, pollTimeoutMs: 5_000 };

test("SV-1: texto-a-video por la API oficial, con costo en creditos declarado", async () => {
  const { server, state } = servidorSeadance("ok");
  const base = await escuchar(server);
  const dir = proyectoConSeadance(base);
  try {
    const r = await tools.execute("generate_video", {
      prompt: "a paper boat drifting into the morning light",
      duration: 5,
      ...RAPIDO,
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.provider, "seadance");
    assert.equal(r.creditosEstimados, 350, "5s a 720p = 350 creditos");
    assert.ok(r.path && fs.existsSync(path.join(dir, r.path)), "el video quedo guardado en el proyecto");
    assert.deepEqual(fs.readFileSync(path.join(dir, r.path)), MP4_FALSO);
    assert.equal(state.uploads, 0, "texto-a-video no sube archivos");
    assert.equal(state.postsVideos, 1);
    assert.equal(state.autorizacion, "Bearer clave-seadance-prueba");
    assert.ok(state.idempotencyKey.length >= 8, "la creacion lleva Idempotency-Key");
    assert.equal(state.ultimoBody.model, "seedance-2.5");
    assert.equal(state.ultimoBody.mode, "text-to-video");
    assert.equal(state.ultimoBody.duration, 5);
    assert.equal(state.ultimoBody.resolution, "720p");
    assert.equal(state.ultimoBody.aspectRatio, "16:9");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SV-2: imagen-a-video sube el fotograma y usa su publicObjectUrl", async () => {
  const { server, state } = servidorSeadance("ok");
  const base = await escuchar(server);
  const dir = proyectoConSeadance(base);
  try {
    fs.writeFileSync(path.join(dir, "public", "assets", "frame-1.png"), PNG_1PX);
    const r = await tools.execute("generate_video", {
      prompt: "the boy runs after the ball, golden hour",
      provider: "seadance",
      duration: 10,
      imagenRuta: "public/assets/frame-1.png",
      ...RAPIDO,
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.creditosEstimados, 700, "10s a 720p = 700 creditos");
    assert.equal(state.uploads, 1);
    assert.equal(state.puts, 1);
    assert.deepEqual(state.putBytes, PNG_1PX, "el PUT lleva los bytes exactos del fotograma");
    assert.equal(state.putHeaders["x-stub-upload"], "si", "el PUT lleva las requiredHeaders");
    assert.equal(state.ultimoBody.mode, "image-to-video");
    assert.equal(state.ultimoBody.firstFrameUrl, PUBLIC_OBJECT_URL);
    assert.equal(state.ultimoBody.aspectRatio, "adaptive");
    assert.equal(state.ultimoBody.duration, 10);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SV-3: el 402 se declara como creditos insuficientes y no se reintenta", async () => {
  const { server, state } = servidorSeadance("sin-creditos");
  const base = await escuchar(server);
  const dir = proyectoConSeadance(base);
  try {
    const r = await tools.execute("generate_video", {
      prompt: "una calle al atardecer",
      provider: "seadance",
      duration: 5,
      ...RAPIDO,
    }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.message, /CREDITOS INSUFICIENTES/);
    assert.match(r.message, /saldo de creditos insuficiente/);
    assert.equal(state.postsVideos, 1, "una sola creacion: el 402 no se reintenta");
    assert.equal(state.getsVideos, 0, "sin tarea no hay sondeo");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SV-4: la tarea failed llega con el error del proveedor y sin video", async () => {
  const { server, state } = servidorSeadance("falla");
  const base = await escuchar(server);
  const dir = proyectoConSeadance(base);
  try {
    const r = await tools.execute("generate_video", {
      prompt: "escena que el proveedor rechaza",
      provider: "seadance",
      duration: 5,
      ...RAPIDO,
    }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.message, /el proveedor rechazo la escena/);
    assert.match(r.message, /reembolso de creditos: completed/);
    assert.equal(state.postsVideos, 1);
    const mp4s = fs.readdirSync(path.join(dir, "public", "assets")).filter((n) => n.endsWith(".mp4"));
    assert.equal(mp4s.length, 0, "un fallo no guarda video");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SV-5: la compuerta de composicion bloquea el retrato antes de la red", async () => {
  const { server, state } = servidorSeadance("ok");
  const base = await escuchar(server);
  const dir = proyectoConSeadance(base);
  try {
    const retrato = path.join(dir, "public", "assets", "retrato-javier.png");
    const frame = path.join(dir, "public", "assets", "frame-1.png");
    fs.writeFileSync(retrato, PNG_1PX);
    fs.writeFileSync(frame, PNG_1PX);
    fs.writeFileSync(
      path.join(dir, ".editcore", "estudio.json"),
      JSON.stringify({
        version: 1,
        biblia: [{ nombre: "Javier", retrato }],
        locaciones: [],
        storyboard: { aprobado: true, clips: [{ toma: 1, descripcion: "clip 1", fotograma: frame }] },
      }),
      "utf8",
    );
    const r = await tools.execute("generate_video", {
      prompt: "the boy smiles",
      provider: "seadance",
      imagenRuta: retrato,
      ...RAPIDO,
    }, dir, true, {});
    assert.equal(r.ok, false);
    assert.equal(r.bloqueado, "composicion");
    assert.equal(state.uploads, 0);
    assert.equal(state.puts, 0);
    assert.equal(state.postsVideos, 0);
    assert.equal(state.getsVideos, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
