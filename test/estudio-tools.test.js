"use strict";

// [BATERIA DEL PUENTE DEL ESTUDIO, 2026-12-02] Las
// herramientas del estudio se ejercitan EXACTAMENTE como
// las usa el agente en produccion: ToolDispatcher real con
// autorizacion, registro via registerEstudioTools y
// dispatch por nombre contra un proyecto temporal en
// disco. Nada de llamar las funciones internas a solas:
// si el puente no esta registrado o el dispatch no llega
// al estado, la bateria lo marca.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ToolDispatcher } = require("../runtime/tool-dispatcher");
const { registerEstudioTools } = require("../runtime/estudio-tools");

const GUION_MINI = [
  "# PRUEBA",
  "",
  "Personajes: Javier, Naomi.",
  "",
  "Toma 1 — La calle",
  "Javier juega con los ninos de la cuadra a la pelota.",
  "",
  "Toma 2 — La banqueta",
  "Javier ve a Naomi jugando sola y se acerca.",
  "",
].join("\n");

function proyectoTemporal() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "editcore-estudio-tools-"));
}

function dispatcherPara(root, canWrite) {
  const dispatcher = new ToolDispatcher({ authorize: async () => true });
  registerEstudioTools(dispatcher, { rootPath: root, canWrite });
  return dispatcher;
}

async function llamar(dispatcher, nombre, input = {}) {
  const r = await dispatcher.dispatch(nombre, input);
  assert.equal(r.ok, true, `${nombre} debe despachar sin error de dispatcher: ${r.error || ""}`);
  return r.result;
}

test("ET-1: con canWrite se registran las 11 herramientas del estudio", () => {
  const root = proyectoTemporal();
  try {
    const dispatcher = dispatcherPara(root, true);
    const names = dispatcher.definitions().map((d) => d.function.name);
    for (const n of [
      "estudio_estado",
      "estudio_contenido",
      "estudio_leer_guion",
      "estudio_cargar_guion",
      "estudio_guardar_biblia",
      "estudio_guardar_ajustes",
      "estudio_registrar_foto",
      "estudio_guardar_storyboard",
      "estudio_aprobar_storyboard",
      "estudio_anotar",
      "estudio_montar",
    ]) {
      assert.ok(names.includes(n), `falta ${n}`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ET-2: sin canWrite solo existen las de lectura y escribir es herramienta desconocida", async () => {
  const root = proyectoTemporal();
  try {
    const dispatcher = dispatcherPara(root, false);
    const names = dispatcher.definitions().map((d) => d.function.name);
    assert.ok(names.includes("estudio_estado"));
    assert.ok(names.includes("estudio_contenido"));
    assert.ok(names.includes("estudio_leer_guion"));
    assert.ok(!names.includes("estudio_guardar_biblia"));
    assert.ok(!names.includes("estudio_registrar_foto"));
    const r = await dispatcher.dispatch("estudio_guardar_biblia", { personajes: [] });
    assert.equal(r.ok, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ET-3: el flujo completo del director aterriza en el estado del proyecto", async () => {
  const root = proyectoTemporal();
  const fuera = proyectoTemporal();
  try {
    const dispatcher = dispatcherPara(root, true);

    // Estado vacio: sin guion, con lista de candidatos.
    let estado = await llamar(dispatcher, "estudio_estado");
    assert.equal(estado.ok, true);
    assert.equal(estado.guion, null);
    assert.ok(Array.isArray(estado.candidatosGuion));

    // El guion entra por el chat (texto pegado).
    const carga = await llamar(dispatcher, "estudio_cargar_guion", { nombre: "guion-prueba.md", contenido: GUION_MINI });
    assert.equal(carga.ok, true);
    const lectura = await llamar(dispatcher, "estudio_leer_guion");
    assert.equal(lectura.ok, true);
    assert.ok(lectura.texto.includes("Toma 1"));
    assert.ok(fs.existsSync(path.join(root, "guion-oficial.md")));

    // La biblia se guarda con bloques.
    const biblia = await llamar(dispatcher, "estudio_guardar_biblia", {
      personajes: [
        { nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "10-year-old boy, short black hair." },
        { nombre: "Naomi", descripcion: "Nina de 10 anos.", bloque: "10-year-old girl, braids and glasses." },
      ],
      locaciones: [{ nombre: "La calle", descripcion: "Calle del barrio al atardecer.", bloque: "residential street at dusk" }],
    });
    assert.equal(biblia.ok, true);
    assert.equal(biblia.personajes.total, 2);
    assert.equal(biblia.locaciones.total, 1);

    // Las confirmaciones de la entrevista aterrizan en ajustes.
    const ajustes = await llamar(dispatcher, "estudio_guardar_ajustes", {
      formato: "9:16",
      estilo: "real",
      casting: "Mexican mestizo from Sinaloa, photorealistic.",
    });
    assert.equal(ajustes.ok, true);
    assert.equal(ajustes.ajustes.formato, "9:16");
    assert.equal(ajustes.ajustes.estilo, "real");
    assert.ok(ajustes.ajustes.casting.includes("Sinaloa"));

    // Una foto puesta en el chat se copia al proyecto y se
    // amarra al personaje.
    const fotoOrigen = path.join(fuera, "naomi-de-gemini.png");
    fs.writeFileSync(fotoOrigen, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const foto = await llamar(dispatcher, "estudio_registrar_foto", { nombre: "Naomi", tipo: "personaje", rutaOrigen: fotoOrigen });
    assert.equal(foto.ok, true);
    assert.ok(foto.ruta.startsWith(path.join(root, "public", "assets")));
    assert.ok(fs.existsSync(foto.ruta));
    const contenido = await llamar(dispatcher, "estudio_contenido");
    assert.equal(contenido.biblia.find((p) => p.nombre === "Naomi").retrato, foto.ruta);

    // La foto de un personaje que no existe NO se copia ni
    // se finge amarrada.
    const antes = fs.readdirSync(path.join(root, "public", "assets")).length;
    const fantasma = await llamar(dispatcher, "estudio_registrar_foto", { nombre: "Fantasma", tipo: "personaje", rutaOrigen: fotoOrigen });
    assert.equal(fantasma.ok, false);
    assert.ok(fantasma.error.includes("Fantasma"));
    assert.equal(fs.readdirSync(path.join(root, "public", "assets")).length, antes);

    // La locacion recibe su placa por base64.
    const placa = await llamar(dispatcher, "estudio_registrar_foto", {
      nombre: "La calle",
      tipo: "locacion",
      datosBase64: Buffer.from([1, 2, 3]).toString("base64"),
      extension: "jpg",
    });
    assert.equal(placa.ok, true);
    assert.ok(fs.existsSync(placa.ruta));

    // El storyboard se guarda sin aprobar.
    const sb = await llamar(dispatcher, "estudio_guardar_storyboard", {
      clips: [
        { toma: 1, descripcion: "Javier juega a la pelota.", prompt: "kids playing ball in the street", duracion: 10, modo: "DIRECTA" },
        { toma: 1, descripcion: "Javier se acerca a Naomi.", prompt: "a boy approaches a girl on the sidewalk", duracion: 10, modo: "DIRECTA" },
      ],
    });
    assert.equal(sb.ok, true);
    assert.equal(sb.storyboard.clips, 2);
    assert.equal(sb.storyboard.aprobado, false);
    assert.equal(sb.costoEstimado.total, 2); // 20 s a 720p (0.10 USD/s)

    // Las generaciones se anotan: fotograma con procedencia,
    // video y hoja; lo inexistente se reporta sin tumbar
    // lo demas.
    const nota = await llamar(dispatcher, "estudio_anotar", {
      fotogramas: { 0: path.join(root, "public", "assets", "frame-1.png"), 9: "fuera-de-rango.png" },
      fotogramasRef: { 0: "v2|hoja-javier.png" },
      videos: { 1: path.join(root, "public", "assets", "clip-t1-2.mp4") },
      hojas: { Javier: path.join(root, "public", "assets", "hoja-javier.png") },
      retratos: { Fantasma: "nadie.png" },
    });
    assert.equal(nota.ok, false); // hay errores reportados
    assert.equal(nota.aplicados.fotogramas, 1);
    assert.equal(nota.aplicados.videos, 1);
    assert.equal(nota.aplicados.hojas, 1);
    assert.ok(nota.errores.some((e) => e.includes("clip 9")));
    assert.ok(nota.errores.some((e) => e.includes("Fantasma")));
    const contenido2 = await llamar(dispatcher, "estudio_contenido");
    assert.ok(contenido2.clips[0].fotograma.endsWith("frame-1.png"));
    assert.equal(contenido2.clips[0].fotogramaRef, "v2|hoja-javier.png");
    assert.ok(contenido2.clips[1].video.endsWith("clip-t1-2.mp4"));
    assert.ok(contenido2.biblia.find((p) => p.nombre === "Javier").hoja.endsWith("hoja-javier.png"));

    // La compuerta de aprobacion la cruza el usuario.
    const aprobacion = await llamar(dispatcher, "estudio_aprobar_storyboard");
    assert.equal(aprobacion.ok, true);
    assert.equal(aprobacion.storyboard.aprobado, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(fuera, { recursive: true, force: true });
  }
});

test("ET-5: la referencia de estilo se registra sin biblia y no amarra ningun retrato", async () => {
  const root = proyectoTemporal();
  try {
    const dispatcher = dispatcherPara(root, true);
    const r = await llamar(dispatcher, "estudio_registrar_foto", {
      tipo: "estilo",
      datosBase64: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64"),
      extension: "png",
    });
    assert.equal(r.ok, true);
    assert.equal(r.tipo, "estilo");
    assert.ok(r.ruta.includes("subida-estilo-"));
    assert.ok(fs.existsSync(r.ruta));
    assert.ok(r.nota.includes("referenciasRutas"));
    const estado = await llamar(dispatcher, "estudio_estado");
    assert.equal(estado.personajes.total, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ET-6: el alcance de produccion se guarda y un tipo invalido cae a todo", async () => {
  const dir = proyectoTemporal();
  try {
    const dispatcher = dispatcherPara(dir, true);
    const r = await llamar(dispatcher, "estudio_guardar_ajustes", { alcance: { tipo: "capitulo", desde: 4, hasta: 6 } });
    assert.equal(r.ajustes.alcance.tipo, "capitulo");
    assert.equal(r.ajustes.alcance.desde, 4);
    assert.equal(r.ajustes.alcance.hasta, 6);
    const r2 = await llamar(dispatcher, "estudio_guardar_ajustes", { alcance: { tipo: "planeta", desde: 1, hasta: 2 } });
    assert.equal(r2.ajustes.alcance.tipo, "todo");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ET-4: el guion puede adoptarse desde un archivo que ya vive en el proyecto", async () => {
  const root = proyectoTemporal();
  try {
    fs.writeFileSync(path.join(root, "guion-violeta.md"), GUION_MINI, "utf8");
    const dispatcher = dispatcherPara(root, true);
    const estado = await llamar(dispatcher, "estudio_estado");
    assert.ok(estado.candidatosGuion.includes("guion-violeta.md"));
    const carga = await llamar(dispatcher, "estudio_cargar_guion", { archivo: "guion-violeta.md" });
    assert.equal(carga.ok, true);
    assert.equal(carga.guion.nombreOriginal, "guion-violeta.md");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
