// Bateria de IMAGEN VIA FAL (2026-12-01).
// Los retratos de la biblia, las placas de locacion y los
// fotogramas del storyboard de CineditCore se generan con la
// misma llave de fal.ai del proyecto (video-gen.json) por la
// API de cola de fal con un modelo FLUX, probado aqui contra
// un servidor local que simula esa API:
//  I-1: con llave, la imagen se genera por la cola de fal y
//       el archivo queda guardado en el proyecto.
//  I-2: sin llave, declara y se detiene sin tocar la red.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const { generateImage } = require("../runtime/image-gen");

// PNG minimo valido (1x1 transparente).
const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);

async function servidorFalImagen() {
  const state = { peticiones: 0, ultimoBody: null, ultimaAuth: "", ultimaRuta: "" };
  const server = http.createServer((req, res) => {
    state.peticiones += 1;
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.ultimaRuta = req.url || "";
        state.ultimoBody = JSON.parse(raw || "{}");
        state.ultimaAuth = req.headers.authorization || "";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          request_id: "img-1",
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
      res.end(JSON.stringify({ images: [{ url: `http://127.0.0.1:${server.address().port}/img.png` }] }));
      return;
    }
    if (req.url === "/img.png") {
      res.writeHead(200, { "content-type": "image/png" });
      res.end(PNG_1PX);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, state };
}

function proyectoTemporal(dir, config) {
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  if (config) {
    fs.writeFileSync(path.join(dir, ".editcore", "video-gen.json"), JSON.stringify(config), "utf8");
  }
}

test("I-1: con llave fal, la imagen se genera y queda en el proyecto", async () => {
  const { server, state } = await servidorFalImagen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falimg-"));
  try {
    const puerto = server.address().port;
    proyectoTemporal(dir, { provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${puerto}` });
    const r = await generateImage(dir, { prompt: "retrato de prueba", nombre: "retrato-prueba" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(state.ultimaAuth, "Key llave-de-prueba");
    assert.equal(state.ultimoBody.prompt, "retrato de prueba");
    assert.ok(r.absolutePath && fs.existsSync(r.absolutePath), "la imagen debe existir en el proyecto");
  } finally {
    server.close();
  }
});

test("I-3: la config REAL de Luis (fal + llave, SIN baseUrl) genera: la compuerta no debe exigir baseUrl a fal", async () => {
  const { server, state } = await servidorFalImagen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falimg-"));
  const previa = process.env.EDITCORE_FAL_BASE_URL;
  try {
    const puerto = server.address().port;
    process.env.EDITCORE_FAL_BASE_URL = `http://127.0.0.1:${puerto}`;
    // Exactamente la forma del video-gen.json de Luis: sin baseUrl.
    proyectoTemporal(dir, { provider: "fal", apiKey: "llave-de-prueba" });
    const r = await generateImage(dir, { prompt: "retrato sin baseUrl" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(state.ultimoBody.prompt, "retrato sin baseUrl");
    assert.ok(r.absolutePath && fs.existsSync(r.absolutePath), "la imagen debe existir en el proyecto");
  } finally {
    if (previa === undefined) delete process.env.EDITCORE_FAL_BASE_URL;
    else process.env.EDITCORE_FAL_BASE_URL = previa;
    server.close();
  }
});

test("I-4: la llave guardada con salto de linea y espacios (el archivo real de Luis) se sanea y genera", async () => {
  const { server, state } = await servidorFalImagen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falimg-"));
  try {
    const puerto = server.address().port;
    // La forma exacta del fallo en vivo: la llave con \n final
    // hacia que Node rechazara el encabezado Authorization
    // (<<Invalid character in header content>>) antes de
    // cualquier peticion: 28 de 28 imagenes muertas.
    proyectoTemporal(dir, { provider: "fal", apiKey: "  llave-de-prueba\n", baseUrl: `http://127.0.0.1:${puerto}` });
    const r = await generateImage(dir, { prompt: "retrato con llave sucia" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(state.ultimaAuth, "Key llave-de-prueba");
  } finally {
    server.close();
  }
});

test("I-2: sin llave, declara y no toca la red", async () => {
  const { server, state } = await servidorFalImagen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falimg-"));
  try {
    const puerto = server.address().port;
    proyectoTemporal(dir, { provider: "fal", apiKey: "", baseUrl: `http://127.0.0.1:${puerto}` });
    const r = await generateImage(dir, { prompt: "retrato sin llave" });
    assert.equal(r.ok, false);
    assert.match(r.message || "", /falta la llave/i);
    assert.equal(state.peticiones, 0);
  } finally {
    server.close();
  }
});

// [I-7: COMPOSICION MULTI-REFERENCIA] El fotograma nace
// en UNA llamada a Kontext multi: el prompt de la escena
// + las fotos de los activos bloqueados (image_urls, en
// orden) + el formato del proyecto. La bateria comprueba
// el endpoint oficial, los campos y que lo guardado es
// la salida de esa unica llamada.
async function servidorFalKontext() {
  const state = { llamadas: [] };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.llamadas.push({ url: req.url || "", body: JSON.parse(raw || "{}") });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ request_id: "kon-1", status_url: `http://127.0.0.1:${puerto}/status`, response_url: `http://127.0.0.1:${puerto}/response` }));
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
      res.end(JSON.stringify({ images: [{ url: `http://127.0.0.1:${server.address().port}/img-final` }] }));
      return;
    }
    if (req.url === "/img-final") { res.writeHead(200, { "content-type": "image/png" }); res.end(Buffer.from("COMPUESTA")); return; }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, state };
}

test("I-7: con referencias, el fotograma nace en una sola llamada Kontext multi (image_urls en orden, formato del proyecto)", async () => {
  const { server, state } = await servidorFalKontext();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-falkon-"));
  try {
    const puerto = server.address().port;
    proyectoTemporal(dir, { provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${puerto}` });
    const refA = `data:image/png;base64,${Buffer.from("HOJA-A").toString("base64")}`;
    const refB = `data:image/jpeg;base64,${Buffer.from("HOJA-B").toString("base64")}`;
    const r = await generateImage(dir, { prompt: "dos personajes en la calle", referenciasDataUris: [refA, refB], aspectRatio: "9:16" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.conReferencia, true);
    assert.equal(state.llamadas.length, 1, "una sola llamada compone la escena entera");
    assert.ok(state.llamadas[0].url.includes("fal-ai/flux-pro/kontext/max/multi"), `endpoint oficial: ${state.llamadas[0].url}`);
    assert.deepEqual(state.llamadas[0].body.image_urls, [refA, refB]);
    assert.equal(state.llamadas[0].body.aspect_ratio, "9:16");
    const guardado = fs.readFileSync(path.join(dir, r.path)).toString();
    assert.equal(guardado, "COMPUESTA", "lo guardado es la escena compuesta con las identidades");
  } finally {
    server.close();
  }
});
