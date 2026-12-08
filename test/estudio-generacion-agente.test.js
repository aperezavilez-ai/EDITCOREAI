"use strict";

// [BATERIA DE GENERACION DEL AGENTE CON REFERENCIAS, 2026-12-02]
// El director trabaja desde el chat: sus herramientas son
// generate_image / generate_video por el ToolDispatcher. Para
// que los fotogramas nazcan de la biblia y los videos de su
// fotograma, las herramientas aceptan RUTAS del proyecto
// (referenciasRutas / imagenRuta) y el motor las lee con la
// misma guarda que el IPC del panel. Probado contra un fal
// simulado, en la forma exacta de produccion:
//  GA-1: generate_image con referenciasRutas compone por
//        Kontext multi (image_urls = data URIs de los archivos).
//  GA-2: una referencia FUERA del proyecto detiene todo y no
//        sale ni una peticion a fal.
//  GA-3: una referencia que no existe detiene todo nombrando
//        el archivo, sin peticion.
//  GA-4: generate_video con imagenRuta va a Wan imagen-a-video
//        con image_url y sin aspect_ratio.
//  GA-5: imagenRuta fuera del proyecto detiene el video.
//  GA-6: sin imagenRuta, el video sigue siendo texto-a-video.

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

async function servidorFal(tipo) {
  const state = { post: 0, ultimoBody: null, ultimaRuta: "" };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.post += 1;
        state.ultimaRuta = req.url || "";
        state.ultimoBody = JSON.parse(raw || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          request_id: "req-1",
          status_url: `http://127.0.0.1:${puerto}/status`,
          response_url: `http://127.0.0.1:${puerto}/response`,
        }));
      });
      return;
    }
    if (req.url === "/status") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "COMPLETED" }));
      return;
    }
    if (req.url === "/response") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(
        tipo === "imagen"
          ? { images: [{ url: `http://127.0.0.1:${puerto}/img.png` }] }
          : { video: { url: `http://127.0.0.1:${puerto}/clip.mp4` } },
      ));
      return;
    }
    if (req.url === "/img.png") {
      res.writeHead(200, { "content-type": "image/png" });
      res.end(PNG_1PX);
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
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, state };
}

function proyectoConFal(server) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-ga-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-gen.json"),
    JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${server.address().port}` }),
    "utf8",
  );
  return dir;
}

function dispatcherPara(root) {
  const dispatcher = new ToolDispatcher({ authorize: async () => true });
  registerBuiltinMultimodalTools(dispatcher, { rootPath: root, canWrite: true });
  return dispatcher;
}

test("GA-1: generate_image con referenciasRutas compone por Kontext multi", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  try {
    const hoja = path.join(dir, "public", "assets", "hoja-javier.png");
    const placa = path.join(dir, "public", "assets", "placa-calle.jpg");
    fs.writeFileSync(hoja, PNG_1PX);
    fs.writeFileSync(placa, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", {
      prompt: "a boy playing ball in the street at dusk",
      aspectRatio: "9:16",
      referenciasRutas: [hoja, placa],
    });
    assert.equal(r.ok, true);
    assert.equal(r.result.ok, true);
    assert.equal(r.result.conReferencia, true);
    assert.ok(state.ultimaRuta.includes("kontext"), `ruta inesperada: ${state.ultimaRuta}`);
    assert.equal(state.ultimoBody.image_urls.length, 2);
    assert.ok(state.ultimoBody.image_urls[0].startsWith("data:image/png"));
    assert.ok(state.ultimoBody.image_urls[1].startsWith("data:image/jpeg"));
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-2: una referencia fuera del proyecto detiene la imagen sin tocar fal", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  const fuera = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-ga-fuera-"));
  try {
    const fotoFuera = path.join(fuera, "foto.png");
    fs.writeFileSync(fotoFuera, PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", { prompt: "escena", referenciasRutas: [fotoFuera] });
    assert.equal(r.ok, true); // el dispatch corre; la herramienta declara el alto
    assert.equal(r.result.ok, false);
    assert.ok(r.result.message.includes("fuera del proyecto"));
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(fuera, { recursive: true, force: true });
  }
});

test("GA-3: una referencia inexistente detiene la imagen nombrando el archivo", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  try {
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", {
      prompt: "escena",
      referenciasRutas: [path.join(dir, "public", "assets", "no-existe.png")],
    });
    assert.equal(r.result.ok, false);
    assert.ok(r.result.message.includes("no-existe.png"));
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-4: generate_video con imagenRuta nace del fotograma (Wan imagen-a-video)", async () => {
  const { server, state } = await servidorFal("video");
  const dir = proyectoConFal(server);
  try {
    const fotograma = path.join(dir, "public", "assets", "frame-1.png");
    fs.writeFileSync(fotograma, PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", {
      prompt: "the boy runs after the ball",
      duration: 10,
      size: "720p",
      imagenRuta: fotograma,
    });
    assert.equal(r.ok, true);
    assert.equal(r.result.ok, true);
    assert.ok(state.ultimaRuta.includes("wan-25-preview/image-to-video"), `ruta inesperada: ${state.ultimaRuta}`);
    assert.ok(state.ultimoBody.image_url.startsWith("data:image/png"));
    assert.equal(state.ultimoBody.aspect_ratio, undefined);
    assert.equal(state.ultimoBody.duration, "10");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-5: imagenRuta fuera del proyecto detiene el video sin tocar fal", async () => {
  const { server, state } = await servidorFal("video");
  const dir = proyectoConFal(server);
  const fuera = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-ga-fuera-"));
  try {
    const fotoFuera = path.join(fuera, "frame.png");
    fs.writeFileSync(fotoFuera, PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", { prompt: "movimiento", imagenRuta: fotoFuera });
    assert.equal(r.result.ok, false);
    assert.ok(r.result.message.includes("fuera del proyecto"));
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(fuera, { recursive: true, force: true });
  }
});

test("GA-6: sin imagenRuta el video sigue siendo texto-a-video", async () => {
  const { server, state } = await servidorFal("video");
  const dir = proyectoConFal(server);
  try {
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_video", { prompt: "olas en la playa", duration: 5, aspectRatio: "16:9" });
    assert.equal(r.result.ok, true);
    assert.ok(!state.ultimaRuta.includes("image-to-video"));
    assert.equal(state.ultimoBody.aspect_ratio, "16:9");
    assert.equal(state.ultimoBody.image_url, undefined);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-7: «fal-ai/flux-pro» (retirado por fal) se traduce al endpoint vigente v1.1", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  try {
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", { prompt: "una calle al atardecer", model: "fal-ai/flux-pro" });
    assert.equal(r.result.ok, true, JSON.stringify(r.result).slice(0, 300));
    assert.equal(state.ultimaRuta, "/fal-ai/flux-pro/v1.1");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-8: un modelo de imagen inventado se niega antes de tocar la red", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  try {
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", { prompt: "una calle", model: "fal-ai/modelo-que-no-existe" });
    assert.equal(r.result.ok, false);
    assert.match(r.result.message, /no reconocido/);
    assert.match(r.result.message, /flux-pro\/v1\.1/);
    assert.equal(state.post, 0, "ninguna peticion salio a la red");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GA-9: las referencias con ruta RELATIVA al proyecto componen (la forma del estado)", async () => {
  const { server, state } = await servidorFal("imagen");
  const dir = proyectoConFal(server);
  try {
    fs.writeFileSync(path.join(dir, "public", "assets", "hoja-javier.png"), PNG_1PX);
    const dispatcher = dispatcherPara(dir);
    const r = await dispatcher.dispatch("generate_image", {
      prompt: "el personaje en la calle",
      referenciasRutas: ["public/assets/hoja-javier.png"],
    });
    assert.equal(r.result.ok, true, JSON.stringify(r.result).slice(0, 300));
    assert.equal(r.result.conReferencia, true);
    assert.ok(state.ultimaRuta.includes("kontext"));
    assert.equal((state.ultimoBody.image_urls || []).length, 1);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
