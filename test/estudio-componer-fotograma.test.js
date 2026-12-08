"use strict";

// [BATERIA COMPONER FOTOGRAMA — FASE 2 DEL REDISENO, 2026-12-02]
// La llamada del fotograma la arma el SISTEMA, no el agente:
// estudio_componer_fotograma recibe personajes/locacion/accion y
// adjunta los activos en orden fijo con los bloques de la biblia,
// verifica la integridad ANTES de gastar y anota el resultado con
// su procedencia. Probado contra un fal simulado, por
// tools.execute (la forma exacta de produccion):
//  CF-1: la composicion sale por Kontext multi con las
//        referencias en orden (personaje, placa), el prompt trae
//        el bloque fijo, el casting y la regla de encuadre (caras
//        visibles, nunca de espaldas), y el fotograma queda
//        anotado en su clip con procedencia v2.
//  CF-2: una referencia que no esta en el disco detiene todo
//        ANTES de la red, nombrando el archivo.
//  CF-3: un personaje fuera de la biblia se niega sin gastar.
//  CF-4: la verificacion del fotograma se registra en el clip
//        (estudio_anotar) y el tablero la muestra (Verificado /
//        Sin verificar).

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
  const state = { post: 0, ultimoBody: null, ultimaRuta: "", llamadas: [], fallarRuta: "" };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.post += 1;
        state.ultimaRuta = req.url || "";
        state.ultimoBody = JSON.parse(raw || "{}");
        state.llamadas.push({ ruta: state.ultimaRuta, body: state.ultimoBody });
        if (state.fallarRuta && state.ultimaRuta.includes(state.fallarRuta)) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ detail: "fallo simulado de la ruta" }));
          return;
        }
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

function proyectoConFal(server) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-cf-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-gen.json"),
    JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${server.address().port}` }),
    "utf8",
  );
  return dir;
}

async function bibliaYStoryboard(root, { retratoEnDisco = true } = {}) {
  if (retratoEnDisco) fs.writeFileSync(path.join(root, "public", "assets", "retrato-javier.png"), PNG_1PX);
  fs.writeFileSync(path.join(root, "public", "assets", "placa-calle.jpg"), PNG_1PX);
  const b = await tools.execute("estudio_guardar_biblia", {
    personajes: [{ nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "10-year-old Mexican mestizo boy, short black hair", retrato: "public/assets/retrato-javier.png" }],
    locaciones: [{ nombre: "La calle", descripcion: "Calle del barrio.", bloque: "quiet residential street in Culiacan, golden hour", referencia: "public/assets/placa-calle.jpg" }],
  }, root, true, {});
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const sb = await tools.execute("estudio_guardar_storyboard", {
    clips: [{ toma: 1, descripcion: "Javier juega a la pelota con los ninos de la cuadra.", prompt: "kids playing ball", duracion: 10, modo: "DIRECTA" }],
  }, root, true, {});
  assert.equal(sb.ok, true, JSON.stringify(sb).slice(0, 200));
  // [FASE 3] Estas pruebas ejercitan la mecanica de la
  // composicion, no la compuerta: el proyecto de prueba
  // corre con la eleccion Auto del usuario.
  await tools.execute("estudio_guardar_ajustes", { modoAutorizacion: "auto" }, root, true, {});
}

test("CF-1: el sistema compone el fotograma con los activos en orden fijo", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Javier"],
      locacion: "La calle",
      accion: "Javier plays ball with five neighborhood kids in the middle of the street",
      camara: "medium shot at eye level",
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    // [PASE AUTOMATICO, 2026-12-03] Componer hace DOS
    // llamadas: Kontext compone y el pase impone la cara.
    // La primera es la de Kontext, con las referencias en
    // orden fijo; la segunda es el pase de identidad.
    assert.equal(state.post, 2, "componer gasto la composicion y el pase automatico");
    assert.ok(state.llamadas[0].ruta.includes("kontext"), `la primera llamada no salio por Kontext: ${state.llamadas[0].ruta}`);
    assert.ok(state.llamadas[1].ruta.includes("nano-banana"), `la segunda llamada no es el pase: ${state.llamadas[1].ruta}`);
    assert.equal(r.paseIdentidad?.aplicado, true, "la salida no declara el pase aplicado");
    assert.equal(r.paseIdentidad?.personaje, "Javier");
    const urls = state.llamadas[0].body.image_urls || [];
    assert.equal(urls.length, 2);
    assert.ok(String(urls[0]).startsWith("data:image/png"), "la primera referencia es el personaje (png)");
    assert.ok(String(urls[1]).startsWith("data:image/jpeg"), "la segunda referencia es la placa (jpg)");
    const prompt = String(state.llamadas[0].body.prompt || "");
    assert.ok(prompt.includes("10-year-old Mexican mestizo boy"), "el prompt no trae el bloque fijo del personaje");
    assert.ok(prompt.includes("quiet residential street in Culiacan"), "el prompt no trae el bloque de la locacion");
    assert.ok(prompt.includes("plays ball with five neighborhood kids"), "el prompt no trae la accion");
    assert.ok(prompt.includes("nunca de espaldas"), "el prompt no impone la regla de encuadre de la receta (rostro reconocible, nunca de espaldas, sin posar)");
    const estado = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    assert.ok(estado.storyboard.clips[0].fotograma, "el fotograma no quedo anotado en el clip");
    assert.ok(fs.existsSync(path.join(dir, estado.storyboard.clips[0].fotograma)), "el fotograma anotado no existe en el disco");
    assert.ok(String(estado.storyboard.clips[0].fotogramaRef || "").startsWith("v2|"));
    // El fotograma final anotado es el del PASE: su
    // procedencia trae la cara de la biblia y la marca del
    // pase, no la composicion cruda.
    assert.ok(estado.storyboard.clips[0].fotogramaRef.includes("retrato-javier.png"));
    assert.ok(estado.storyboard.clips[0].fotogramaRef.includes("pase-identidad"), "el fotograma final no es el del pase automatico");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-2: una referencia fuera del disco detiene la composicion antes de gastar", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir, { retratoEnDisco: false });
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Javier"],
      locacion: "La calle",
      accion: "Javier plays ball",
    }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.error || "", /retrato-javier\.png/);
    assert.match(r.error || "", /no esta en el disco/);
    assert.equal(state.post, 0, "ninguna peticion salio a la red");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-3: un personaje fuera de la biblia se niega sin gastar", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Inventado"],
      accion: "alguien juega",
    }, dir, true, {});
    assert.equal(r.ok, false);
    assert.match(r.error || "", /no esta en la biblia/);
    assert.equal(state.post, 0);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-4: la verificacion del fotograma se registra y el tablero la muestra", async () => {
  const { server } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const frame = path.join(dir, "public", "assets", "frame-1.png");
    fs.writeFileSync(frame, PNG_1PX);
    await tools.execute("estudio_anotar", { fotogramas: { 0: frame } }, dir, true, {});
    const v = await tools.execute("estudio_anotar", {
      verificaciones: { 0: { cumple: true, notas: "Se ve a Javier de frente, reconocible, jugando con cinco ninos en la calle." } },
    }, dir, true, {});
    assert.equal(v.ok, true, JSON.stringify(v).slice(0, 300));
    const estado = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    assert.equal(estado.storyboard.clips[0].verificacion.cumple, true);
    assert.ok(estado.storyboard.clips[0].verificacion.notas.includes("de frente"));
    const renderer = fs.readFileSync(path.join(__dirname, "..", "renderer.js"), "utf8");
    assert.ok(renderer.includes("Sin verificar"), "el tablero no marca los fotogramas sin verificar");
    assert.ok(renderer.includes("Verificado"), "el tablero no marca los fotogramas verificados");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-5: una escena sin personajes compone sin pase y sin error", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: [],
      locacion: "La calle",
      accion: "an empty street at dawn, no people",
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(state.post, 1, "sin personajes solo sale la composicion");
    assert.equal(r.paseIdentidad, undefined, "sin personaje no hay pase que declarar");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-6: si el pase falla, el fotograma queda pero el fallo se declara", async () => {
  const { server, state } = await servidorFal();
  state.fallarRuta = "nano-banana";
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Javier"],
      locacion: "La calle",
      accion: "Javier plays ball in the street",
    }, dir, true, {});
    assert.equal(r.ok, true, "la composicion en si salio");
    assert.equal(r.paseIdentidad?.aplicado, false, "el pase no se aplico y asi se declara");
    assert.ok(String(r.advertencia || "").includes("PASE DE IDENTIDAD"), "la advertencia nombra el pase no aplicado");
    const estado = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    assert.ok(estado.storyboard.clips[0].fotograma, "el fotograma compuesto quedo anotado");
    assert.ok(!String(estado.storyboard.clips[0].fotogramaRef || "").includes("pase-identidad"), "el fotograma anotado es el compuesto, no uno de pase");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CF-7: con motor nano-banana la composicion sale por nano-banana/edit, no por Kontext", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    await bibliaYStoryboard(dir);
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Javier"],
      locacion: "La calle",
      accion: "Javier sits alone on the sidewalk in front of his house, angry, arms crossed",
      motor: "nano-banana",
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    const rutas = state.llamadas.map((l) => l.ruta);
    assert.ok(rutas.some((x) => x.includes("nano-banana-2.1")), `ninguna llamada fue a nano-banana: ${rutas.join(" | ")}`);
    assert.ok(!rutas.some((x) => x.includes("kontext")), `Kontext no debio llamarse: ${rutas.join(" | ")}`);
  } finally {
    server.close();
  }
});

test("CF-8: la receta de Buzzy — identidad por referencia, exclusiones nombradas, locacion resuelta por tokens", async () => {
  const { server, state } = await servidorFal();
  const dir = proyectoConFal(server);
  try {
    fs.writeFileSync(path.join(dir, "public", "assets", "retrato-naomi.png"), PNG_1PX);
    await bibliaYStoryboard(dir);
    const b2 = await tools.execute("estudio_guardar_biblia", {
      personajes: [
        { nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "10-year-old Mexican mestizo boy, short black hair", retrato: "public/assets/retrato-javier.png" },
        { nombre: "Naomi", descripcion: "Nina de 8 anos.", bloque: "8-year-old Mexican girl, braids", retrato: "public/assets/retrato-naomi.png" },
      ],
    }, dir, true, {});
    assert.equal(b2.ok, true, JSON.stringify(b2).slice(0, 200));
    const r = await tools.execute("estudio_componer_fotograma", {
      indice: 0,
      personajes: ["Javier"],
      locacion: "EXT. La calle",
      accion: "Javier sits alone on the sidewalk, angry, arms crossed",
      motor: "nano-banana",
    }, dir, true, {});
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    const prompt = state.llamadas.map((l) => l.body?.prompt || "").find((p) => p.includes("Instante y accion")) || "";
    assert.ok(prompt.includes("<<<image_1>>> es el retrato de Javier"), `sin la clausula de identidad por referencia: ${prompt.slice(0, 300)}`);
    assert.ok(prompt.includes("no copiar la pose ni el fondo del retrato"), "el retrato debe aportar identidad, no pose ni fondo");
    assert.ok(prompt.includes("No incluir a: Naomi"), `la ausente debe nombrarse en las exclusiones: ${prompt.slice(0, 400)}`);
    assert.ok(prompt.includes("no collage"), "sin la clausula anti-collage");
    assert.ok(!prompt.includes("faces the camera"), "la regla vieja que obligaba a posar sigue presente");
  } finally {
    server.close();
  }
});
