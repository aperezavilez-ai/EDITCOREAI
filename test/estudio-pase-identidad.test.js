"use strict";

// [BATERIA PASE DE IDENTIDAD, 2026-12-02] Luis juzgo los
// fotogramas compuestos: «se parecen pero no son el mismo de la
// biblia». El endpoint dedicado fal-ai/face-swap ya no existe
// en fal (404 en su pagina oficial); el modelo vigente de
// consistencia de sujeto es google/nano-banana-2.1/edit.
// estudio_pase_identidad impone la cara de la biblia sobre el
// fotograma existente, sin regenerar la escena:
//  PI-1: el pase sale por nano-banana-2.1/edit con el fotograma
//        primero y la cara despues, el resultado reemplaza al
//        fotograma del clip con procedencia del pase y la
//        verificacion anterior se borra (la imagen nueva nace
//        sin verificar).
//  PI-2: un clip sin fotograma se niega antes de la red.
//  PI-3: un personaje fuera de la biblia se niega sin gastar.
//  PI-4: «Javier» resuelve a «Javier niño» cuando es la unica
//        variante de la biblia, y la resolucion se declara.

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

async function servidorFal() {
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
      res.end(JSON.stringify({ images: [{ url: `http://127.0.0.1:${puerto}/img.png` }] }));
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

async function proyectoConFotograma(server, { conFotograma = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-pi-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-gen.json"),
    JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${server.address().port}` }),
    "utf8",
  );
  fs.writeFileSync(path.join(dir, "public", "assets", "retrato-javier.jpg"), PNG_1PX);
  fs.writeFileSync(path.join(dir, "public", "assets", "frame-clip-1.png"), PNG_1PX);
  const b = await tools.execute("estudio_guardar_biblia", {
    personajes: [{ nombre: "Javier niño", descripcion: "Nino de 10 anos.", bloque: "10-year-old Mexican mestizo boy, short black hair", retrato: "public/assets/retrato-javier.jpg" }],
    locaciones: [],
  }, dir, true, {});
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const sb = await tools.execute("estudio_guardar_storyboard", {
    clips: [{ toma: 1, descripcion: "Javier juega a la pelota.", prompt: "kids playing", duracion: 10, modo: "DIRECTA" }],
  }, dir, true, {});
  assert.equal(sb.ok, true, JSON.stringify(sb).slice(0, 200));
  // [FASE 3] La mecanica del pase, no la compuerta: Auto.
  await tools.execute("estudio_guardar_ajustes", { modoAutorizacion: "auto" }, dir, true, {});
  if (conFotograma) {
    const a = await tools.execute("estudio_anotar", {
      fotogramas: { 0: "public/assets/frame-clip-1.png" },
      verificaciones: { 0: { cumple: false, notas: "Se parece pero no es el de la biblia." } },
    }, dir, true, {});
    assert.equal(a.ok, true, JSON.stringify(a).slice(0, 200));
  }
  return dir;
}

test("PI-1: el pase impone la cara de la biblia sobre el fotograma existente", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyectoConFotograma(server);
  try {
    const r = await tools.execute("estudio_pase_identidad", { indice: 0, personaje: "Javier niño" }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    assert.ok(state.ultimaRuta.includes("google/nano-banana-2.1/edit"), `ruta inesperada: ${state.ultimaRuta}`);
    const urls = state.ultimoBody.image_urls || [];
    assert.equal(urls.length, 2);
    assert.ok(String(urls[0]).startsWith("data:image/png"), "la primera imagen es el fotograma (png)");
    assert.ok(String(urls[1]).startsWith("data:image/jpeg"), "la segunda imagen es la cara de la biblia (jpg)");
    assert.ok(String(state.ultimoBody.prompt || "").includes("recognizably the same person"));
    const estado = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    const clip = estado.storyboard.clips[0];
    assert.notEqual(clip.fotograma, "public/assets/frame-clip-1.png", "el fotograma debio ser reemplazado por el del pase");
    assert.ok(fs.existsSync(path.join(dir, clip.fotograma)), "el fotograma del pase no existe en el disco");
    assert.ok(String(clip.fotogramaRef || "").includes("pase-identidad"));
    assert.equal(clip.verificacion, undefined, "la verificacion anterior debio borrarse: la imagen nueva nace sin verificar");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PI-2: un clip sin fotograma se niega antes de la red", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyectoConFotograma(server, { conFotograma: false });
  try {
    const r = await tools.execute("estudio_pase_identidad", { indice: 0, personaje: "Javier niño" }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.error || "", /aun no tiene fotograma/);
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PI-3: un personaje fuera de la biblia se niega sin gastar", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyectoConFotograma(server);
  try {
    const r = await tools.execute("estudio_pase_identidad", { indice: 0, personaje: "Fantasma" }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.error || "", /no esta en la biblia/);
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PI-4: «Javier» resuelve a la unica variante «Javier niño» y lo declara", async () => {
  const { server } = await servidorFal();
  const dir = await proyectoConFotograma(server);
  try {
    const r = await tools.execute("estudio_pase_identidad", { indice: 0, personaje: "Javier" }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.personaje, "Javier niño");
    assert.equal(r.resueltoComo, "Javier niño");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PI-5: la llave de fal con salto de linea final no mata el encabezado (el archivo real de Luis)", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyectoConFotograma(server);
  try {
    // El video-gen.json real de Luis guarda la llave con un
    // salto de linea final: generateImage la recorta desde el
    // incidente de las 28 imagenes; el pase nacio sin recorte
    // y murio en vivo con «Invalid character in header
    // content». Esta es la forma exacta de ese archivo.
    fs.writeFileSync(
      path.join(dir, ".editcore", "video-gen.json"),
      JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba\n", baseUrl: `http://127.0.0.1:${server.address().port}` }),
      "utf8",
    );
    const r = await tools.execute("estudio_pase_identidad", { indice: 0, personaje: "Javier niño" }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(state.post, 1, "la llamada llego a la red con la llave saneada");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
