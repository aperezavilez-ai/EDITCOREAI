// ============================================================
// [TABLERO HONESTO, 2026-12-03] La enfermedad cazada en vivo
// en Violeta: el estado anunciaba «Video listo» del clip 1
// con una ruta absoluta cuyo archivo NO existia en el disco
// (ni en assets ni en todo D:\PROGRAMAS IA), y el boton
// Descargar de la tarjeta fallaba tragandose el error tras
// un «(reintentar)». La correccion: resumen() declara por
// clip si su fotograma y su video estan en el disco (la
// misma comprobacion de verificarActivos), la tarjeta pinta
// «listo» solo lo que existe y no ofrece un boton muerto, y
// ambos botones Descargar (tarjeta y adjuntos del chat)
// muestran el error real del IPC.
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const estudio = require("../runtime/estudio-video");

function proyecto() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-dh-"));
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  return dir;
}

test("DH-1: resumen declara el video y el fotograma contra el disco", () => {
  const dir = proyecto();
  try {
    const sb = estudio.guardarStoryboard(dir, [
      { toma: 1, descripcion: "Clip con video perdido.", prompt: "shot one", duracion: 10, modo: "DIRECTA" },
      { toma: 1, descripcion: "Clip con video real.", prompt: "shot two", duracion: 10, modo: "DIRECTA" },
      { toma: 1, descripcion: "Clip sin nada.", prompt: "shot three", duracion: 10, modo: "DIRECTA" },
    ]);
    assert.equal(sb.ok, true, JSON.stringify(sb).slice(0, 200));
    const perdido = path.join(dir, "public", "assets", "video-que-no-existe.mp4");
    const real = path.join(dir, "public", "assets", "video-real.mp4");
    fs.writeFileSync(real, Buffer.from("mp4"));
    estudio.guardarVideoClip(dir, 0, perdido);
    estudio.guardarVideoClip(dir, 1, real);
    const r = estudio.resumen(dir);
    assert.equal(r.ok, true);
    const clips = r.estado.storyboard.clips;
    assert.equal(clips[0].videoEnDisco, "no-esta-en-el-disco", "el video perdido no se declara");
    assert.equal(clips[1].videoEnDisco, "ok", "el video real no se declara ok");
    assert.equal(clips[2].videoEnDisco, "sin-registrar", "el clip sin video no se declara sin-registrar");
    assert.equal(clips[0].fotogramaEnDisco, "sin-registrar");
    // Las banderas son de lectura: el estado guardado no las
    // persiste (guardarStoryboard reconstruye por campos).
    const crudo = JSON.parse(fs.readFileSync(path.join(dir, ".editcore", "estudio.json"), "utf8"));
    assert.equal(crudo.storyboard.clips[0].videoEnDisco, undefined, "la bandera de disco se persistio en el estado");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("DH-2: la superficie honesta de la tarjeta y de los botones Descargar", () => {
  const leer = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const ren = leer("renderer.js");
  const vid = leer("runtime/estudio-video.js");
  assert.ok(vid.includes("videoEnDisco = estadoEnDisco"), "resumen no calcula la bandera del video");
  assert.ok(vid.includes("fotogramaEnDisco = estadoEnDisco"), "resumen no calcula la bandera del fotograma");
  assert.ok(ren.includes('clip.videoEnDisco !== "no-esta-en-el-disco"'), "la tarjeta no condiciona el video al disco");
  assert.ok(ren.includes("Video no está en el disco"), "falta el chip honesto del video");
  assert.ok(ren.includes("Fotograma no está en el disco"), "falta el chip honesto del fotograma");
  assert.ok(ren.includes("function mensajeErrorIpc"), "falta el limpiador del error del IPC");
  assert.ok(ren.includes("Descargar: ${mensajeErrorIpc(e)}"), "el boton de la tarjeta no muestra el error real");
  assert.ok(ren.includes("descargar.title = mensajeErrorIpc(e)"), "el boton de adjuntos del chat no muestra el error real");
});
