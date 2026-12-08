// Bateria de VIDEO IMAGEN->VIDEO VIA FAL (2026-12-02).
// El video de un clip de CineditCore nace de su fotograma
// (Wan 2.5 image-to-video en fal): el fotograma es el
// primer cuadro (image_url, data URI aceptada) y el
// prompt dirige el movimiento. Contrato verificado contra
// la documentacion oficial de fal (prompt e image_url
// requeridos; resolution 480p/720p/1080p; duration 5/10;
// salida video.url). Probado contra un servidor local que
// simula la API de cola:
//  V-1: con imagen, la llamada va al modelo image-to-video
//       con image_url y SIN aspect_ratio, y el MP4 queda
//       guardado en el proyecto.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const { generateVideo } = require("../runtime/image-gen");

const MP4_FALSO = Buffer.from("00000018667479706d70343200000000", "hex");

async function servidorFalVideo() {
  const state = { ultimoBody: null, ultimaRuta: "" };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.ultimaRuta = req.url || "";
        state.ultimoBody = JSON.parse(raw || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          request_id: "vid-1",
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
      res.end(JSON.stringify({ video: { url: `http://127.0.0.1:${server.address().port}/clip.mp4` } }));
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

test("V-1: con fotograma, el video nace de la imagen (image_url oficial, sin aspect_ratio) y el MP4 queda en el proyecto", async () => {
  const { server, state } = await servidorFalVideo();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falvid-"));
  try {
    const puerto = server.address().port;
    fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".editcore", "video-gen.json"), JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${puerto}` }), "utf8");
    const dataUri = `data:image/png;base64,${Buffer.from("FOTOGRAMA").toString("base64")}`;
    const r = await generateVideo(dir, { prompt: "los ninos juegan, camara fija", duration: 10, resolution: "720p", imageDataUri: dataUri });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(state.ultimaRuta.includes("fal-ai/wan-25-preview/image-to-video"), `ruta usada: ${state.ultimaRuta}`);
    assert.equal(state.ultimoBody.image_url, dataUri);
    assert.equal(state.ultimoBody.aspect_ratio, undefined, "con imagen no se manda aspect_ratio: la imagen manda en el encuadre");
    assert.equal(state.ultimoBody.duration, "10");
    assert.equal(state.ultimoBody.resolution, "720p");
    assert.ok(r.path && r.path.endsWith(".mp4"), `ruta del MP4: ${r.path}`);
    assert.ok(fs.existsSync(path.join(dir, r.path)), "el MP4 queda guardado en el proyecto");
  } finally {
    server.close();
  }
});
