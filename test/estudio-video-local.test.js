"use strict";
// Bateria VIDEO-LOCAL (2026-12-05): estudio_generar_video_local
// corre el motor LOCAL del usuario (ComfyUI en su maquina, Wan
// 2.2 5B GGUF) por su API HTTP: $0 por generacion. Un ComfyUI
// falso en 127.0.0.1 graba cada llamada y sirve el historial y
// el MP4; se verifica la cadena completa (descubrimiento de
// modelos por /object_info, subida, grafo sustituido, sondeo,
// descarga, anotacion) y las negativas honestas (servidor
// apagado, compuerta en Ask con costo $0 declarado).
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const estudio = require("../runtime/estudio-video");
const { ejecutarVideoLocal } = require("../runtime/estudio-tools");

const FOTO_BYTES = Buffer.alloc(2048, 3);
const VIDEO_BYTES = Buffer.from("MP4-DE-JUGUETE-LOCAL");
let server; let port; let raiz = "";
let grafoRecibido = null;

const INFO = {
  UnetLoaderGGUF: { input: { required: { unet_name: [["FastWan2.2-TI2V-5B-Q4_K_M.gguf", "otro-modelo.gguf"]] } } },
  // Como la maquina real de Luis: el cargador GGUF no lista
  // el umt5 fp8 (.safetensors); lo lista el CLIPLoader del
  // nucleo. El motor debe caer a esa clase y corregir el grafo.
  CLIPLoaderGGUF: { input: { required: { clip_name: [["clip-de-juguete.gguf"]] } } },
  CLIPLoader: { input: { required: { clip_name: [["umt5_xxl_fp8_e4m3fn_scaled.safetensors"]] } } },
  VAELoader: { input: { required: { vae_name: [["wan_2.1_vae.safetensors", "ae.safetensors"]] } } },
  LoadImage: {}, CLIPTextEncode: {}, WanImageToVideo: {}, ModelSamplingSD3: {},
  KSampler: {}, VAEDecode: {}, CreateVideo: {}, SaveVideo: {},
};

function proyectoTemporal(modo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cine-local-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(path.join(dir, "public", "assets", "foto.png"), FOTO_BYTES);
  const estado = {
    ajustes: { formato: "9:16", calidad: "720p", modoAutorizacion: modo },
    biblia: { personajes: [] }, locaciones: [], storyboard: { clips: [
      { prompt: "un nino sentado en la banqueta", descripcion: "clip de prueba", duracion: 4, toma: 0, fotograma: "public/assets/foto.png", video: "" },
    ] },
  };
  estudio.guardarEstado(dir, estado);
  fs.writeFileSync(path.join(dir, ".editcore", "video-local.json"), JSON.stringify({ baseUrl: `http://127.0.0.1:${port}` }), "utf8");
  return dir;
}

test.before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "GET" && url.pathname === "/system_stats") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ devices: [{ name: "Fake GPU 6GB" }] })); return; }
    if (req.method === "GET" && url.pathname === "/object_info") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(INFO)); return; }
    if (req.method === "POST" && url.pathname === "/upload/image") { req.on("data", () => {}); req.on("end", () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ name: "foto.png", subfolder: "", type: "input" })); }); return; }
    if (req.method === "POST" && url.pathname === "/prompt") {
      let body = ""; req.on("data", (c) => { body += c; });
      req.on("end", () => { grafoRecibido = JSON.parse(body).prompt; res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ prompt_id: "p-1", number: 1 })); });
      return;
    }
    if (req.method === "GET" && url.pathname === "/history/p-1") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ "p-1": { status: { completed: true, status_str: "success" }, outputs: { "12": { videos: [{ filename: "salida.mp4", subfolder: "", type: "output" }] } } } })); return; }
    if (req.method === "GET" && url.pathname === "/view") { res.writeHead(200, { "Content-Type": "video/mp4" }); res.end(VIDEO_BYTES); return; }
    res.writeHead(404); res.end("no");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
});
test.after(() => server && server.close());

test("LV-1 la cadena local completa anota el video y el grafo lleva los modelos reales descubiertos", async () => {
  raiz = proyectoTemporal("auto");
  const r = await ejecutarVideoLocal(raiz, { indice: 0, movimiento: "the boy stands up slowly" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.costo, "$0");
  const estado = estudio.leerEstado(raiz);
  assert.match(estado.storyboard.clips[0].video, /^public\/assets\/video-local-clip-/);
  const bytes = fs.readFileSync(path.join(raiz, estado.storyboard.clips[0].video));
  assert.deepEqual(bytes, VIDEO_BYTES);
  // El grafo encolado: modelos descubiertos de /object_info, no adivinados.
  assert.equal(grafoRecibido["1"].inputs.unet_name, "FastWan2.2-TI2V-5B-Q4_K_M.gguf");
  assert.equal(grafoRecibido["1"].class_type, "UnetLoaderGGUF");
  assert.equal(grafoRecibido["2"].inputs.clip_name, "umt5_xxl_fp8_e4m3fn_scaled.safetensors");
  assert.equal(grafoRecibido["2"].class_type, "CLIPLoader");
  assert.equal(grafoRecibido["3"].inputs.vae_name, "wan_2.1_vae.safetensors");
  assert.equal(grafoRecibido["4"].inputs.image, "foto.png");
  assert.equal(grafoRecibido["7"].inputs.width, 480);
  assert.equal(grafoRecibido["7"].inputs.height, 832);
  assert.equal(grafoRecibido["7"].inputs.length, 97); // 4 s a 24 fps, 4n+1
  const bitacora = JSON.parse(fs.readFileSync(path.join(raiz, ".editcore", "local-ultimo.json"), "utf8"));
  assert.ok(bitacora.pasos.some((p) => p.paso === "descarga"));
  assert.ok(bitacora.pasos.some((p) => p.paso === "anotado"));
});

test("LV-2 con ComfyUI apagado se niega declarandolo y no anota nada", async () => {
  const dir = proyectoTemporal("auto");
  fs.writeFileSync(path.join(dir, ".editcore", "video-local.json"), JSON.stringify({ baseUrl: "http://127.0.0.1:1" }), "utf8");
  const r = await ejecutarVideoLocal(dir, { indice: 0 });
  assert.equal(r.ok, false);
  assert.match(r.error, /ComfyUI no responde/);
  assert.equal(estudio.leerEstado(dir).storyboard.clips[0].video, "");
});

test("LV-3 en modo Ask sin autorizacion la compuerta se niega declarando costo $0", async () => {
  const dir = proyectoTemporal("ask");
  const r = await ejecutarVideoLocal(dir, { indice: 0 });
  assert.equal(r.ok, false);
  assert.match(r.error, /COMPUERTA/);
  assert.equal(r.cotizacion.costo.includes("$0"), true);
});

test("LV-5 la plantilla viva trae el cableado canonico de WanImageToVideo al KSampler", () => {
  // La primera corrida en vivo murio en la validacion de
  // ComfyUI: el KSampler leia latent_image de la salida 0 de
  // WanImageToVideo (CONDITIONING) en vez de la 2 (LATENT), y
  // positive/negative directos del texto en vez de las salidas
  // ya condicionadas con la imagen. El servidor falso acepta
  // cualquier grafo: esta es la guarda estatica de esa clase.
  const plantilla = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "runtime", "workflows-comfyui", "wan-i2v-5b.json"), "utf8"));
  const ks = plantilla.grafo["9"].inputs;
  assert.deepEqual(ks.positive, ["7", 0]);
  assert.deepEqual(ks.negative, ["7", 1]);
  assert.deepEqual(ks.latent_image, ["7", 2]);
  assert.deepEqual(plantilla.grafo["10"].inputs.samples, ["9", 0]);
});

test("LV-4 la herramienta esta registrada como escritura y cableada en las superficies", () => {
  const { registerEstudioTools } = require("../runtime/estudio-tools");
  const registradas = [];
  registerEstudioTools({ register: (t) => registradas.push(t) }, { rootPath: raiz || os.tmpdir(), canWrite: true });
  const herramienta = registradas.find((t) => t.name === "estudio_generar_video_local");
  assert.ok(herramienta, "la herramienta existe en el dispatcher del estudio");
  assert.equal(herramienta.write, true);
  for (const archivo of ["runtime/tools/tools.js", "runtime/tools/classify.js", "runtime/tools/nuevo/adaptador.js"]) {
    const texto = fs.readFileSync(path.join(__dirname, "..", archivo), "utf8");
    assert.ok(texto.includes("estudio_generar_video_local"), `${archivo} conoce la herramienta`);
  }
});
