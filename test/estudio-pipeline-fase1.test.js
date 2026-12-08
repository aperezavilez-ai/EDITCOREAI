"use strict";

// [BATERIA PIPELINE DE CINE — FASE 1 DEL REDISENO, 2026-12-02]
// La sesion de cine como pipeline con estado, no como
// conversacion con herramientas sueltas (rediseño aprobado por
// Luis tras el alto del 2026-12-02). Esta fase no genera nada:
//  PV-1: estudio_verificar_activos reporta contra el DISCO cada
//        retrato/hoja/placa/fotograma/video (la enfermedad que
//        dejo las 13 locaciones de Violeta «no estan en el
//        disco» sin que nadie lo viera).
//  PV-2: estudio_reparar_referencias re-apunta por nombre lo
//        que el disco si tiene y declara lo que no pudo.
//  PV-3: estudio_estado reporta la ETAPA del pipeline derivada
//        del estado (desglose -> biblia -> storyboard ->
//        fotogramas), para que el director sepa donde va.
//  PV-4: las tarjetas sirven el video: el chat pinta un
//        reproductor para los medios entregados y el tablero
//        trae Descargar en los clips con video y en el montaje
//        (juicio de Luis: «no pueden reproducir el video y no
//        hay opcion de descargar»).
// Todo corre por tools.execute: la forma exacta de produccion.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const tools = require("../runtime/tools/tools");

const PNG_1PX = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);

function proyecto() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-pv-"));
  fs.mkdirSync(path.join(root, "public", "assets"), { recursive: true });
  return root;
}

test("PV-1 y PV-2: verificar ve las referencias podridas y reparar las re-apunta por nombre", async () => {
  const root = proyecto();
  try {
    fs.writeFileSync(path.join(root, "public", "assets", "javier.png"), PNG_1PX);
    fs.writeFileSync(path.join(root, "public", "assets", "la calle.jpg"), PNG_1PX);
    const biblia = await tools.execute("estudio_guardar_biblia", {
      personajes: [
        { nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "boy", retrato: "public/assets/retrato-que-no-existe.png" },
        { nombre: "Fantasma", descripcion: "Sin archivo.", bloque: "ghost", retrato: "public/assets/fantasma.png" },
      ],
      locaciones: [{ nombre: "La calle", descripcion: "Calle del barrio.", bloque: "street", referencia: "public/assets/placa-vieja.jpg" }],
    }, root, true, {});
    assert.equal(biblia.ok, true, JSON.stringify(biblia).slice(0, 200));

    const ver = await tools.execute("estudio_verificar_activos", {}, root, true, {});
    assert.equal(ver.ok, true, JSON.stringify(ver).slice(0, 200));
    const javier = ver.personajes.find((p) => p.nombre === "Javier");
    assert.equal(javier.retrato, "no-esta-en-el-disco");
    const calle = ver.locaciones.find((l) => l.nombre === "La calle");
    assert.equal(calle.referencia, "no-esta-en-el-disco");
    assert.equal(ver.totales.locaciones.faltanEnDisco, 1);

    const rep = await tools.execute("estudio_reparar_referencias", {}, root, true, {});
    assert.equal(rep.ok, true, JSON.stringify(rep).slice(0, 300));
    const nombresReparados = rep.reparados.map((r) => r.nombre).sort();
    assert.deepEqual(nombresReparados, ["Javier", "La calle"]);
    assert.ok(rep.sinReparar.some((s) => s.nombre === "Fantasma"), "lo irreparable se declara, no se finge");

    const estado = JSON.parse(fs.readFileSync(path.join(root, ".editcore", "estudio.json"), "utf8"));
    assert.equal(estado.biblia.find((p) => p.nombre === "Javier").retrato, "public/assets/javier.png");
    assert.equal(estado.locaciones[0].referencia, "public/assets/la calle.jpg");

    const ver2 = await tools.execute("estudio_verificar_activos", {}, root, true, {});
    assert.equal(ver2.personajes.find((p) => p.nombre === "Javier").retrato, "ok");
    assert.equal(ver2.locaciones[0].referencia, "ok");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("PV-2b: la reparacion busca tambien en subcarpetas (las placas viven en locations/)", async () => {
  const root = proyecto();
  try {
    fs.mkdirSync(path.join(root, "public", "assets", "locations"), { recursive: true });
    fs.writeFileSync(path.join(root, "public", "assets", "locations", "image-locacion-calle-culiacan-tarde-1796264300160-6629.jpg"), PNG_1PX);
    const biblia = await tools.execute("estudio_guardar_biblia", {
      personajes: [],
      locaciones: [{ nombre: "La calle", descripcion: "Calle del barrio.", bloque: "street", referencia: "public/assets/placa-que-no-existe.jpg" }],
    }, root, true, {});
    assert.equal(biblia.ok, true, JSON.stringify(biblia).slice(0, 200));
    const rep = await tools.execute("estudio_reparar_referencias", {}, root, true, {});
    assert.equal(rep.ok, true, JSON.stringify(rep).slice(0, 300));
    assert.equal(rep.reparados.length, 1);
    assert.equal(rep.reparados[0].ahora, "public/assets/locations/image-locacion-calle-culiacan-tarde-1796264300160-6629.jpg");
    const estado = JSON.parse(fs.readFileSync(path.join(root, ".editcore", "estudio.json"), "utf8"));
    assert.equal(estado.locaciones[0].referencia, "public/assets/locations/image-locacion-calle-culiacan-tarde-1796264300160-6629.jpg");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("PV-3: la etapa del pipeline avanza con el estado", async () => {
  const root = proyecto();
  try {
    await tools.execute("estudio_cargar_guion", { nombre: "guion.txt", contenido: "TOMA 1\nJavier juega a la pelota con los ninos de la cuadra en la calle del barrio.\n" }, root, true, {});
    let e = await tools.execute("estudio_estado", {}, root, true, {});
    assert.equal(e.pipeline.etapa, "desglose", JSON.stringify(e.pipeline));
    await tools.execute("estudio_guardar_biblia", {
      personajes: [{ nombre: "Javier", descripcion: "Nino.", bloque: "boy" }],
      locaciones: [{ nombre: "La calle", descripcion: "Calle.", bloque: "street" }],
    }, root, true, {});
    e = await tools.execute("estudio_estado", {}, root, true, {});
    assert.equal(e.pipeline.etapa, "biblia");
    await tools.execute("estudio_guardar_storyboard", {
      clips: [{ toma: 1, descripcion: "Javier juega.", prompt: "kids playing", duracion: 10, modo: "DIRECTA" }],
    }, root, true, {});
    e = await tools.execute("estudio_estado", {}, root, true, {});
    assert.equal(e.pipeline.etapa, "storyboard");
    assert.equal(e.pipeline.storyboardAprobado, false);
    const frame = path.join(root, "public", "assets", "frame-1.png");
    fs.writeFileSync(frame, PNG_1PX);
    await tools.execute("estudio_anotar", { fotogramas: { 0: frame } }, root, true, {});
    e = await tools.execute("estudio_estado", {}, root, true, {});
    assert.equal(e.pipeline.etapa, "fotogramas");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("PV-4: las tarjetas reproducen y descargan el video (chat y tablero)", () => {
  const renderer = fs.readFileSync(path.join(__dirname, "..", "renderer.js"), "utf8");
  const ini = renderer.indexOf("function pintarArchivosEntregados");
  assert.ok(ini >= 0);
  const cuerpo = renderer.slice(ini, ini + 5000);
  assert.ok(cuerpo.includes("mp4"), "el filtro de entregados sigue dejando el video fuera");
  assert.ok(cuerpo.includes('createElement("video")'), "la tarjeta del chat no crea reproductor de video");
  assert.ok(cuerpo.includes("msg-attachment-video"), "el video del chat no lleva su clase de reproductor");
  assert.ok(renderer.includes("botonDescargarArchivo(clip.video)"), "la tarjeta del clip en el tablero no trae Descargar");
  assert.ok(renderer.includes("botonDescargarArchivo(e.montaje.ruta)"), "la tarjeta del montaje no trae Descargar");
});
