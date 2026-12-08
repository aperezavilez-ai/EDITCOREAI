"use strict";

// [BATERIA PASE POR BOTON + ERRORES A LA VISTA, 2026-12-03]
// Juicios en vivo que la motivan: el agente de chat unas
// veces no llamaba estudio_pase_identidad (registro del
// 2026-12-03: pasos 0, estado inventado) y otras confundia
// el indice (pidio el clip 2, sin fotograma, por «clip 1»).
// El pase sale del chat: la tarjeta del clip lo ejecuta por
// IPC contra la MISMA funcion de la herramienta.
//  PB-1: ejecutarPaseIdentidad (la funcion que el IPC
//        llama) impone la cara y anota el fotograma nuevo.
//  PB-2: sin fotograma, el error es el real y no hay red.
//  PB-3: la superficie: canal y puente del pase, boton en
//        la tarjeta, barra de chats que viaja al panel,
//        «Actualizar» del tablero retirado, panel que ya no
//        queda bajo la barra de estado, tarjeta de error.
//  PB-4: errores a la vista en forma de produccion: un
//        turno real (manejarChatNuevo) cuya herramienta
//        falla devuelve el fallo ESTRUCTURADO (fallos) con
//        el mensaje real, para pintarlo en la burbuja.
//  PB-5: sin personaje declarado, el pase lo resuelve
//        desde la procedencia del fotograma (un clic).
//  PB-6: una procedencia con dos personajes no adivina:
//        pide declararlo y no gasta.
//  PB-7: la superficie: juicio «Es el / No es el» por IPC,
//        video sin controles nativos, guarda de cine.
//  PB-8: la guarda viaja en el sistema del turno real
//        solo cuando el proyecto es de cine (marcador).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const tools = require("../runtime/tools/tools");
const { ejecutarPaseIdentidad } = require("../runtime/estudio-tools");
const { manejarChatNuevo } = require("../runtime/tools/nuevo/adaptador");

const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);

async function servidorFal() {
  const state = { post: 0, ultimaRuta: "" };
  const server = http.createServer((req, res) => {
    const puerto = server.address().port;
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        state.post += 1;
        state.ultimaRuta = req.url || "";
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

async function proyecto(server, { conFotograma = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-pb-"));
  fs.mkdirSync(path.join(dir, ".editcore"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".editcore", "video-gen.json"),
    JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba\n", baseUrl: `http://127.0.0.1:${server.address().port}` }),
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

test("PB-1: la funcion del IPC impone la identidad y anota el fotograma nuevo", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyecto(server);
  try {
    const r = await ejecutarPaseIdentidad(dir, { indice: 0, personaje: "Javier niño" });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    assert.ok(state.ultimaRuta.includes("google/nano-banana-2.1/edit"), `ruta inesperada: ${state.ultimaRuta}`);
    const estado = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    const clip = estado.storyboard.clips[0];
    assert.notEqual(clip.fotograma, "public/assets/frame-clip-1.png");
    assert.ok(String(clip.fotogramaRef || "").includes("pase-identidad"));
    assert.equal(clip.verificacion, undefined, "el fotograma nuevo nace sin verificar");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PB-2: sin fotograma, la funcion del IPC devuelve el error real sin tocar la red", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyecto(server, { conFotograma: false });
  try {
    const r = await ejecutarPaseIdentidad(dir, { indice: 0, personaje: "Javier niño" });
    assert.equal(r.ok, false);
    assert.ok(String(r.error || "").includes("aun no tiene fotograma"), String(r.error || ""));
    assert.equal(state.post, 0, "no debio salir ninguna llamada");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PB-3: la superficie del pase automatico y de la barra del chat en el panel", () => {
  const leer = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const main = leer("main.js");
  const pre = leer("preload.js");
  const ren = leer("renderer.js");
  const html = leer("index.html");
  const css = leer("styles.css");
  const toolsSrc = leer("runtime/estudio-tools.js");
  assert.ok(main.includes('"estudio:pase-identidad"'), "falta el canal IPC del pase");
  assert.ok(main.includes("ejecutarPaseIdentidad"), "el IPC no llama la funcion unica del pase");
  assert.ok(pre.includes("paseIdentidad"), "falta paseIdentidad en el puente editcoreEstudio");
  // [SIN BOTONES, 2026-12-03] Regla de Luis: la identidad
  // la toma el sistema, no el usuario con clics. La
  // tarjeta NO lleva boton del pase ni selector; el pase
  // corre automatico al componer (herramienta) y al
  // regenerar un fotograma desde el panel (Modificar).
  assert.ok(!ren.includes("estudioAplicarPaseBoton"), "volvio el boton del pase a la tarjeta");
  assert.ok(!ren.includes("abrirSelectorPase"), "volvio el selector de personaje a la tarjeta");
  assert.ok(toolsSrc.includes("PASE AUTOMATICO"), "componer no corre el pase automatico");
  assert.ok(toolsSrc.includes("paseIdentidad = { aplicado: true"), "componer no declara el pase en su salida");
  assert.ok(ren.includes("api.paseIdentidad"), "el camino de Modificar del panel no corre el pase automatico");
  assert.ok(ren.includes('"chatTabsBar", "promptQueue"'), "la barra de chats no viaja con el chat al panel");
  assert.ok(ren.includes("[...estudioChatRespaldo].reverse()"), "la restauracion del chat no es en orden inverso");
  assert.ok(!html.includes("estudioRecargarBtn"), "el «Actualizar» del tablero sigue en index.html");
  assert.ok(!ren.includes("estudioRecargarBtn"), "el listener del «Actualizar» sigue en renderer.js");
  assert.ok(css.includes("bottom: 22px"), "el panel no termina sobre la barra de estado (botones cortados)");
  assert.ok(css.includes(".msg-fallos-turno"), "falta el estilo de la tarjeta de error del turno");
  assert.ok(ren.includes("pintarFallosDelTurno"), "el renderer no pinta los fallos del turno en la burbuja");
});

test("PB-5: sin personaje declarado, el pase lo resuelve desde la procedencia del fotograma", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyecto(server, { conFotograma: false });
  try {
    const a = await tools.execute("estudio_anotar", {
      fotogramas: { 0: "public/assets/frame-clip-1.png" },
      fotogramasRef: { 0: "v2|public/assets/retrato-javier.jpg|public/assets/placa-calle.jpg" },
    }, dir, true, {});
    assert.equal(a.ok, true, JSON.stringify(a).slice(0, 200));
    const r = await ejecutarPaseIdentidad(dir, { indice: 0 });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    assert.equal(r.personaje, "Javier niño");
    assert.equal(r.personajeOrigen, "procedencia");
    assert.ok(state.ultimaRuta.includes("google/nano-banana-2.1/edit"));
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PB-6: una procedencia con dos personajes no adivina: pide declararlo y no gasta", async () => {
  const { server, state } = await servidorFal();
  const dir = await proyecto(server, { conFotograma: false });
  try {
    fs.writeFileSync(path.join(dir, "public", "assets", "retrato-naomi.jpg"), PNG_1PX);
    const b2 = await tools.execute("estudio_guardar_biblia", {
      personajes: [
        { nombre: "Javier niño", descripcion: "Nino de 10 anos.", bloque: "boy", retrato: "public/assets/retrato-javier.jpg" },
        { nombre: "Naomi niña", descripcion: "Nina de 9 anos.", bloque: "girl", retrato: "public/assets/retrato-naomi.jpg" },
      ],
      locaciones: [],
    }, dir, true, {});
    assert.equal(b2.ok, true, JSON.stringify(b2).slice(0, 200));
    const a = await tools.execute("estudio_anotar", {
      fotogramas: { 0: "public/assets/frame-clip-1.png" },
      fotogramasRef: { 0: "v2|public/assets/retrato-javier.jpg|public/assets/retrato-naomi.jpg" },
    }, dir, true, {});
    assert.equal(a.ok, true, JSON.stringify(a).slice(0, 200));
    const r = await ejecutarPaseIdentidad(dir, { indice: 0 });
    assert.equal(r.ok, false);
    assert.ok(/declara/.test(String(r.error || "")), String(r.error || ""));
    assert.equal(state.post, 0, "no debio salir ninguna llamada");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PB-7: sin botones de juicio en la tarjeta, el video propio y la guarda", () => {
  const leer = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const main = leer("main.js");
  const pre = leer("preload.js");
  const ren = leer("renderer.js");
  const adp = leer("runtime/tools/nuevo/adaptador.js");
  // [SIN BOTONES, 2026-12-03] El juicio de identidad no
  // es una fila de botones: el usuario mira el tablero y
  // lo dice en el chat. Nada del canal de botones queda.
  assert.ok(!main.includes('"estudio:anotar-verificacion"'), "quedo el canal IPC de los botones de juicio");
  assert.ok(!pre.includes("anotarVerificacion"), "quedo anotarVerificacion en el puente");
  assert.ok(!ren.includes("estudioAnotarVerificacionBoton"), "quedo la accion de los botones de juicio");
  assert.ok(!ren.includes("Es él") && !ren.includes("No es él"), "quedan botones de juicio en la tarjeta");
  assert.ok(ren.includes("videoClicReproducir"), "falta el manejador de video sin controles nativos");
  assert.ok(!ren.includes("controls = true"), "queda un video con controles nativos de Chromium");
  assert.ok(adp.includes("GUARDA DE CINE"), "falta la guarda de cine en el adaptador");
  assert.ok(adp.includes("PROYECTO DE CINE"), "falta el texto de la guarda en el adaptador");
});

test("PB-8: la guarda viaja en el sistema del turno solo cuando el proyecto es de cine", async () => {
  const { server } = await servidorFal();
  const dir = await proyecto(server, { conFotograma: false });
  try {
    const correr = async (conMarcador) => {
      const marcador = path.join(dir, ".editcore", "cine.json");
      if (conMarcador) fs.writeFileSync(marcador, "{}", "utf8");
      else if (fs.existsSync(marcador)) fs.rmSync(marcador);
      let sistemaCapturado = "";
      const callChat = async (args) => {
        const msgs = Array.isArray(args?.messages) ? args.messages : [];
        sistemaCapturado = msgs.filter((m) => m.role === "system").map((m) => String(m.content || "")).join("\n");
        return { content: "Listo.", toolCalls: [], usage: { total_tokens: 5 }, finishReason: "stop" };
      };
      await manejarChatNuevo(
        {
          providerKey: "meai",
          model: "glm-5.2",
          apiKey: "sk-prueba",
          apiBaseUrl: "https://api.meai.cloud/v1",
          projectRoot: dir,
          message: "¿Como va la produccion?",
          history: [],
          messages: [],
          helpers: {},
        },
        { callChat, toolsMod: tools, execute: tools.execute, getToolDefinitions: tools.getToolDefinitions },
      );
      return sistemaCapturado;
    };
    const conGuarda = await correr(true);
    assert.ok(conGuarda.includes("PROYECTO DE CINE"), "la guarda no llego al sistema del turno de cine");
    assert.ok(conGuarda.includes("estudio_estado"), "la guarda no ordena leer el estado con la herramienta");
    const sinGuarda = await correr(false);
    assert.ok(!sinGuarda.includes("PROYECTO DE CINE"), "la guarda se coló en un proyecto que no es de cine");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PB-4: un turno real con la herramienta fallando devuelve el fallo estructurado y legible", async () => {
  const { server } = await servidorFal();
  const dir = await proyecto(server, { conFotograma: false });
  try {
    let llamadas = 0;
    const callChat = async () => {
      llamadas += 1;
      if (llamadas === 1) {
        return {
          content: "",
          toolCalls: [{ id: "tc-1", type: "function", function: { name: "estudio_pase_identidad", arguments: JSON.stringify({ indice: 0, personaje: "Javier niño" }) } }],
          usage: { total_tokens: 10 },
          finishReason: "tool_calls",
        };
      }
      return { content: "El pase no se pudo aplicar.", toolCalls: [], usage: { total_tokens: 10 }, finishReason: "stop" };
    };
    const out = await manejarChatNuevo(
      {
        providerKey: "meai",
        model: "glm-5.2",
        apiKey: "sk-prueba",
        apiBaseUrl: "https://api.meai.cloud/v1",
        projectRoot: dir,
        message: "Aplica el pase de identidad al fotograma del clip 1 con Javier niño",
        history: [],
        messages: [],
        helpers: {},
      },
      { callChat, toolsMod: tools, execute: tools.execute, getToolDefinitions: tools.getToolDefinitions },
    );
    assert.ok(Array.isArray(out.fallos), "el resultado del turno no trae fallos estructurados");
    assert.equal(out.fallos.length, 1, JSON.stringify(out.fallos).slice(0, 300));
    assert.equal(out.fallos[0].nombre, "estudio_pase_identidad");
    assert.ok(out.fallos[0].resumen.includes("aun no tiene fotograma"), out.fallos[0].resumen);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
