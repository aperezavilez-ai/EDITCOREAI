"use strict";

// [BATERIA SEEDANCE VIA ME AI + COMPUERTA DE COMPOSICION, 2026-12-02]
// El motor de CINE de Luis: Seedance registrado en su proveedor ME AI
// como el modelo «sd-2-c2», con un token propio (SEEDANCE) que vive
// en .editcore/video-meai.json del proyecto — detras del motor,
// nunca en el modal del chat. Y la compuerta de composicion: ningun
// video nace de un retrato/hoja de la biblia ni de una placa de
// locacion (el error que produjo el «video» de estudio fotografico).
// Probado contra una pasarela ME AI simulada, por el ToolDispatcher
// real (la forma exacta de produccion):
//  SM-1: generate_video con model sd-2-c2 crea la tarea en
//        /video/generations con el token SEEDANCE y la imagen del
//        fotograma, consulta su estado y guarda el MP4.
//  SM-2: imagenRuta = un retrato de la biblia -> la compuerta se
//        niega y NO sale ni una peticion a la red.
//  SM-3: sin video-meai.json, pedir sd-2-c2 declara el archivo que
//        falta (no usa la configuracion de fal).
//  SM-4: si ME AI marca la tarea como fallida, el error real del
//        proveedor llega tal cual al resultado.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { ToolDispatcher, registerBuiltinMultimodalTools } = require("../runtime/tool-dispatcher");

const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);
const MP4_FALSO = Buffer.from("00000018667479706d70343200000000", "hex");

function servidorMeai(modo) {
  const state = { post: 0, ultimoBody: null, ultimaRuta: "", autorizacion: "" };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST" && req.url === "/video/generations") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.post += 1;
        state.ultimaRuta = req.url || "";
        state.autorizacion = String(req.headers.authorization || "");
        state.ultimoBody = JSON.parse(raw || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: modo === "falla" ? "task-9" : "task-1" }));
      });
      return;
    }
    if (req.method === "GET" && req.url === "/video/generations/task-1") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "succeeded", data: { url: `http://127.0.0.1:${puerto}/clip.mp4` } }));
      return;
    }
    if (req.method === "GET" && req.url === "/video/generations/task-9") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "failed", error: { message: "contenido rechazado por el filtro" } }));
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
  return `http://127.0.0.1:${server.address().port}`;
}

function proyectoBase() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-sm-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  return dir;
}

function escribirMeai(dir, baseUrl) {
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-meai.json"),
    JSON.stringify({ provider: "meai", baseUrl, model: "sd-2-c2", apiKey: "sk-seedance-prueba" }),
    "utf8",
  );
}

function dispatcherPara(root) {
  const dispatcher = new ToolDispatcher({ authorize: async () => true });
  registerBuiltinMultimodalTools(dispatcher, { rootPath: root, canWrite: true });
  return dispatcher;
}

test("SM-1: Seedance via ME AI genera desde el fotograma y guarda el MP4", async () => {
  const { server, state } = servidorMeai("ok");
  const base = await escuchar(server);
  const dir = proyectoBase();
  try {
    escribirMeai(dir, base);
    const fotograma = path.join(dir, "public", "assets", "frame-1.png");
    fs.writeFileSync(fotograma, PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", {
      prompt: "the boy runs after the ball, golden hour",
      model: "sd-2-c2",
      duration: 5,
      imagenRuta: fotograma,
    });
    assert.equal(r.result.ok, true, JSON.stringify(r.result).slice(0, 300));
    assert.equal(state.post, 1);
    assert.equal(state.ultimaRuta, "/video/generations");
    assert.equal(state.autorizacion, "Bearer sk-seedance-prueba");
    assert.equal(state.ultimoBody.model, "sd-2-c2");
    assert.equal(state.ultimoBody.duration, 5);
    assert.ok(String(state.ultimoBody.image || "").startsWith("data:image/png"), "la imagen del fotograma viaja en el cuerpo");
    const mp4s = fs.readdirSync(path.join(dir, "public", "assets")).filter((n) => n.endsWith(".mp4"));
    assert.equal(mp4s.length, 1);
    assert.deepEqual(fs.readFileSync(path.join(dir, "public", "assets", mp4s[0])), MP4_FALSO);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SM-2: la compuerta se niega a animar un retrato de la biblia", async () => {
  const { server, state } = servidorMeai("ok");
  const base = await escuchar(server);
  const dir = proyectoBase();
  try {
    escribirMeai(dir, base);
    const retrato = path.join(dir, "public", "assets", "retrato-javier.png");
    fs.writeFileSync(retrato, PNG_1PX);
    fs.writeFileSync(
      path.join(dir, ".editcore", "estudio.json"),
      JSON.stringify({ version: 1, biblia: [{ nombre: "Javier", retrato }], locaciones: [], storyboard: { clips: [] } }),
      "utf8",
    );
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", {
      prompt: "the boy smiles",
      model: "sd-2-c2",
      imagenRuta: retrato,
    });
    assert.equal(r.result.ok, false);
    assert.equal(r.result.bloqueado, "composicion");
    assert.match(r.result.message, /fotograma de escena/);
    assert.equal(state.post, 0, "ninguna peticion salio a la red");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SM-3: sin video-meai.json, sd-2-c2 declara el archivo que falta", async () => {
  const dir = proyectoBase();
  try {
    fs.writeFileSync(
      path.join(dir, ".editcore", "video-gen.json"),
      JSON.stringify({ provider: "fal", apiKey: "llave-fal" }),
      "utf8",
    );
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", { prompt: "una calle al atardecer", model: "sd-2-c2" });
    assert.equal(r.result.ok, false);
    assert.equal(r.result.available, false);
    assert.match(r.result.message, /video-meai\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SM-4: el error real de ME AI llega tal cual", async () => {
  const { server } = servidorMeai("falla");
  const base = await escuchar(server);
  const dir = proyectoBase();
  try {
    escribirMeai(dir, base);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", { prompt: "escena delicada", model: "sd-2-c2", duration: 5 });
    assert.equal(r.result.ok, false);
    assert.match(r.result.message, /contenido rechazado por el filtro/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function proyectoConStoryboard(dir, { aprobado = false, conVideoEnClip0 = false } = {}) {
  const f1 = path.join(dir, "public", "assets", "frame-1.png");
  const f2 = path.join(dir, "public", "assets", "frame-2.png");
  fs.writeFileSync(f1, PNG_1PX);
  fs.writeFileSync(f2, PNG_1PX);
  const clips = [
    { toma: 1, descripcion: "clip 1", fotograma: f1, ...(conVideoEnClip0 ? { video: path.join(dir, "public", "assets", "clip-1.mp4") } : {}) },
    { toma: 1, descripcion: "clip 2", fotograma: f2 },
  ];
  fs.writeFileSync(
    path.join(dir, ".editcore", "estudio.json"),
    JSON.stringify({ version: 1, biblia: [], locaciones: [], storyboard: { aprobado, clips } }),
    "utf8",
  );
  return { f1, f2 };
}

test("SM-5: con storyboard, una imagen que no es fotograma anotado no genera video", async () => {
  const { server, state } = servidorMeai("ok");
  const base = await escuchar(server);
  const dir = proyectoBase();
  try {
    escribirMeai(dir, base);
    proyectoConStoryboard(dir);
    const suelta = path.join(dir, "public", "assets", "suelta.png");
    fs.writeFileSync(suelta, PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", { prompt: "movimiento", model: "sd-2-c2", imagenRuta: suelta });
    assert.equal(r.result.ok, false);
    assert.equal(r.result.bloqueado, "pipeline");
    const r2 = await dispatcher.dispatch("generate_video", { prompt: "movimiento", model: "sd-2-c2" });
    assert.equal(r2.result.ok, false);
    assert.equal(r2.result.bloqueado, "pipeline");
    assert.equal(state.post, 0, "ninguna peticion salio a la red");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SM-6: sin aprobar solo pasa la muestra; aprobado pasa el lote", async () => {
  const { server, state } = servidorMeai("ok");
  const base = await escuchar(server);
  const dir = proyectoBase();
  try {
    escribirMeai(dir, base);
    const { f1, f2 } = proyectoConStoryboard(dir);
    const dispatcher = dispatcherPara(dir);
    const noMuestra = await dispatcher.dispatch("generate_video", { prompt: "clip 2", model: "sd-2-c2", imagenRuta: f2 });
    assert.equal(noMuestra.result.ok, false);
    assert.equal(noMuestra.result.bloqueado, "pipeline");
    assert.equal(state.post, 0);
    const muestra = await dispatcher.dispatch("generate_video", { prompt: "clip 1", model: "sd-2-c2", imagenRuta: f1 });
    assert.equal(muestra.result.ok, true, JSON.stringify(muestra.result).slice(0, 300));
    assert.equal(state.post, 1);
    proyectoConStoryboard(dir, { conVideoEnClip0: true });
    const otraMuestra = await dispatcher.dispatch("generate_video", { prompt: "clip 1 otra vez", model: "sd-2-c2", imagenRuta: f1 });
    assert.equal(otraMuestra.result.ok, false);
    assert.equal(otraMuestra.result.bloqueado, "pipeline");
    proyectoConStoryboard(dir, { aprobado: true, conVideoEnClip0: true });
    const lote = await dispatcher.dispatch("generate_video", { prompt: "clip 2", model: "sd-2-c2", imagenRuta: f2 });
    assert.equal(lote.result.ok, true, JSON.stringify(lote.result).slice(0, 300));
    assert.equal(state.post, 2);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
