"use strict";

// [BATERIA DEL MONTAJE, 2026-12-02] El montaje une los
// clips con video del storyboard en un solo MP4 y, en el
// modo musical, pega la cancion como pista. MJ-1/MJ-2
// fijan los argumentos y la resolucion del binario;
// MJ-3/MJ-4 fijan los altos honestos (sin clips, clip
// perdido); MJ-5/MJ-6 son el extremo a extremo REAL con
// el ffmpeg que resuelve el propio modulo (se saltan
// donde no haya binario: en la maquina del usuario el
// binario viaja con el paquete en runtime/bin/).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { resolverFfmpeg, argumentosMontaje, montarProyecto } = require("../runtime/estudio-montaje");
const estudio = require("../runtime/estudio-video");

test("MJ-1: los argumentos copian sin cancion y mapean la cancion como audio con ella", () => {
  const sin = argumentosMontaje({ lista: "lista.txt", salida: "final.mp4" });
  assert.deepEqual(sin, ["-y", "-f", "concat", "-safe", "0", "-i", "lista.txt", "-c", "copy", "final.mp4"]);
  const con = argumentosMontaje({ lista: "lista.txt", salida: "final.mp4", cancion: "cancion.mp3" });
  assert.ok(con.includes("-map") && con.includes("0:v:0") && con.includes("1:a:0"));
  assert.ok(con.includes("aac") && con.includes("-shortest"));
  assert.equal(con[con.length - 1], "final.mp4");
});

test("MJ-2: el resolver honra el orden de candidatos y declara vacio sin ninguno", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const falso = path.join(dir, "ffmpeg");
    fs.writeFileSync(falso, "x");
    const porEnv = resolverFfmpeg({ env: { EDITCORE_FFMPEG: falso, PATH: "" }, binDir: path.join(dir, "vacio"), estatico: null, pathDirs: [] });
    assert.equal(porEnv, falso);
    const ninguno = resolverFfmpeg({ env: { PATH: "" }, binDir: path.join(dir, "vacio"), estatico: null, pathDirs: [] });
    assert.equal(ninguno, "");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MJ-3: sin clips con video el montaje se detiene declarándolo", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const r = await montarProyecto(dir, {});
    assert.equal(r.ok, false);
    assert.ok(r.error.includes("Todavía no hay clips con video"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MJ-4: un clip cuyo video ya no existe detiene el montaje nombrándolo", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    estudio.guardarStoryboard(dir, [{ toma: 1, prompt: "x", duracion: 5 }]);
    estudio.guardarVideoClip(dir, 0, path.join(dir, "public", "assets", "perdido.mp4"));
    const r = await montarProyecto(dir, {});
    assert.equal(r.ok, false);
    assert.ok(r.error.includes("perdido.mp4"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const BIN = resolverFfmpeg();
const sinBin = BIN ? false : "sin binario ffmpeg en este entorno";

function crearClip(bin, destino, color) {
  execFileSync(bin, [
    "-y",
    "-f", "lavfi", "-i", `color=c=${color}:s=320x240:r=10:d=1`,
    "-f", "lavfi", "-i", "sine=frequency=440:d=1",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", destino,
  ], { stdio: "pipe" });
}

function duracionDe(bin, archivo) {
  try {
    execFileSync(bin, ["-i", archivo], { stdio: "pipe" });
  } catch (e) {
    const texto = String(e.stderr || "");
    const m = texto.match(/Duration: (\d+):(\d+):([\d.]+)/);
    assert.ok(m, `sin duracion legible en ${archivo}: ${texto.slice(0, 200)}`);
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  throw new Error("ffmpeg -i debio salir con error al solo informar");
}

test("MJ-5: extremo a extremo — dos clips se unen en un MP4 del doble de largo", { skip: sinBin }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const assets = path.join(dir, "public", "assets");
    fs.mkdirSync(assets, { recursive: true });
    const c1 = path.join(assets, "clip-t1-1.mp4");
    const c2 = path.join(assets, "clip-t1-2.mp4");
    crearClip(BIN, c1, "red");
    crearClip(BIN, c2, "blue");
    estudio.guardarStoryboard(dir, [
      { toma: 1, prompt: "a", duracion: 5 },
      { toma: 1, prompt: "b", duracion: 5 },
    ]);
    estudio.guardarVideoClip(dir, 0, c1);
    estudio.guardarVideoClip(dir, 1, c2);
    const r = await montarProyecto(dir, {});
    assert.equal(r.ok, true, r.error || "");
    assert.equal(r.clips, 2);
    assert.ok(fs.existsSync(r.ruta));
    const d = duracionDe(BIN, r.ruta);
    assert.ok(d >= 1.8 && d <= 2.4, `duracion del montaje: ${d}`);
    const estado = estudio.leerEstado(dir);
    assert.equal(estado.montaje.ruta, r.ruta);
    assert.equal(estado.montaje.clips, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MJ-7: el montaje por tomas une solo el tramo pedido", { skip: sinBin }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const assets = path.join(dir, "public", "assets");
    fs.mkdirSync(assets, { recursive: true });
    const c1 = path.join(assets, "clip-t1-1.mp4");
    const c2 = path.join(assets, "clip-t2-1.mp4");
    crearClip(BIN, c1, "red");
    crearClip(BIN, c2, "blue");
    estudio.guardarStoryboard(dir, [
      { toma: 1, prompt: "a", duracion: 5 },
      { toma: 2, prompt: "b", duracion: 5 },
    ]);
    estudio.guardarVideoClip(dir, 0, c1);
    estudio.guardarVideoClip(dir, 1, c2);
    const r = await montarProyecto(dir, { tomas: [2], nombreSalida: "escena-2" });
    assert.equal(r.ok, true, r.error || "");
    assert.equal(r.clips, 1);
    const d = duracionDe(BIN, r.ruta);
    assert.ok(d >= 0.8 && d <= 1.4, `solo la toma 2: ${d}`);
    const fuera = await montarProyecto(dir, { tomas: [9] });
    assert.equal(fuera.ok, false);
    assert.ok(fuera.error.includes("tomas 9"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MJ-8: sin tomas en la llamada, manda el alcance guardado en los ajustes", { skip: sinBin }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const assets = path.join(dir, "public", "assets");
    fs.mkdirSync(assets, { recursive: true });
    const c1 = path.join(assets, "clip-t1-1.mp4");
    const c2 = path.join(assets, "clip-t2-1.mp4");
    crearClip(BIN, c1, "red");
    crearClip(BIN, c2, "blue");
    estudio.guardarStoryboard(dir, [
      { toma: 1, prompt: "a", duracion: 5 },
      { toma: 2, prompt: "b", duracion: 5 },
    ]);
    estudio.guardarVideoClip(dir, 0, c1);
    estudio.guardarVideoClip(dir, 1, c2);
    estudio.guardarAjustes(dir, { alcance: { tipo: "toma", desde: 1, hasta: 1 } });
    const r = await montarProyecto(dir, {});
    assert.equal(r.ok, true, r.error || "");
    assert.equal(r.clips, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MJ-6: con cancion, el montaje la lleva como pista de audio", { skip: sinBin }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-mj-"));
  try {
    const assets = path.join(dir, "public", "assets");
    fs.mkdirSync(assets, { recursive: true });
    const c1 = path.join(assets, "clip-t1-1.mp4");
    crearClip(BIN, c1, "green");
    const cancion = path.join(dir, "cancion.wav");
    execFileSync(BIN, ["-y", "-f", "lavfi", "-i", "sine=frequency=220:d=3", cancion], { stdio: "pipe" });
    estudio.guardarStoryboard(dir, [{ toma: 1, prompt: "a", duracion: 5 }]);
    estudio.guardarVideoClip(dir, 0, c1);
    const r = await montarProyecto(dir, { cancionRuta: cancion, nombreSalida: "video-musical" });
    assert.equal(r.ok, true, r.error || "");
    assert.equal(r.conCancion, true);
    assert.ok(r.ruta.endsWith("video-musical.mp4"));
    const d = duracionDe(BIN, r.ruta);
    assert.ok(d >= 0.8 && d <= 1.4, `la cancion se recorta al video: ${d}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
