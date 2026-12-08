// Bateria del PANEL DE PRODUCCION DE VIDEO — Fase A (2026-12-01).
// El panel guarda la produccion dentro del proyecto: guion
// oficial como archivo, estado en .editcore/estudio.json, biblia
// y storyboard editables, y la aprobacion del storyboard como
// compuerta (sin ella no hay produccion: regla de Luis).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const estudio = require("../runtime/estudio-video");

const GUION = [
  "VIOLETA",
  "Guion Cinematografico.",
  "",
  "Personajes:",
  "",
  "Don Josue, Dona Ofelia, Javier, Naomi.",
  "",
  "Toma 1. - EXT. Calle casa Javier. Tarde-noche.",
  "Javier juega con los ninos de la cuadra.",
  "",
  "Toma 2. INT. Casa de Don Josue. Tarde.",
  "Don Josue se alista para salir.",
  "",
  "Toma 3. EXT. Catedral. Dia.",
  "La marcha avanza.",
  "",
  "FIN.",
  "",
].join("\n");

function proyecto() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "estudio-panel-"));
}

test("P-1: cargar el guion lo guarda como oficial y lo analiza sin inventar", () => {
  const tmp = proyecto();
  const r = estudio.cargarGuion(tmp, "VIOLETA final.docx.txt", GUION);
  assert.equal(r.ok, true);
  assert.equal(r.guion.archivo, "guion-oficial.txt");
  assert.ok(fs.existsSync(path.join(tmp, "guion-oficial.txt")));
  assert.equal(r.guion.analisis.totalTomas, 3);
  assert.equal(r.guion.analisis.terminaEnFin, true);
  assert.ok(r.guion.analisis.personajesDeclarados.includes("Javier"));
  assert.ok(r.guion.analisis.locacionesDetectadas.some((l) => l.includes("Calle casa Javier")));
  assert.equal(r.estado.paso, 2);
});

test("P-2: el guion oficial se relee completo desde el proyecto", () => {
  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  const r = estudio.leerGuion(tmp);
  assert.equal(r.ok, true);
  assert.equal(r.texto, GUION);
});

test("P-3: la biblia guarda tarjetas validas y descarta basura", () => {
  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  const r = estudio.guardarBiblia(tmp, [
    { nombre: "Javier nino", bloque: "JN block", retrato: "" },
    { nombre: "  ", bloque: "sin nombre" },
    null,
  ], [{ nombre: "Calle", bloque: "street block" }]);
  assert.equal(r.ok, true);
  assert.equal(r.estado.biblia.length, 1);
  assert.equal(r.estado.biblia[0].nombre, "Javier nino");
  assert.equal(r.estado.locaciones.length, 1);
  assert.equal(r.estado.paso, 3);
});

test("P-4: storyboard normaliza y la aprobacion exige clips", () => {
  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  const sinClips = estudio.aprobarStoryboard(tmp);
  assert.equal(sinClips.ok, false);
  const g = estudio.guardarStoryboard(tmp, [
    { toma: 1, prompt: "prompt uno", duracion: 7, modo: "IMPLICACION" },
    { toma: 1, prompt: "prompt dos", duracion: 5 },
  ]);
  assert.equal(g.estado.storyboard.clips[0].duracion, 10);
  assert.equal(g.estado.storyboard.clips[0].modo, "IMPLICACION");
  assert.equal(g.estado.storyboard.clips[1].duracion, 5);
  const okA = estudio.aprobarStoryboard(tmp);
  assert.equal(okA.ok, true);
  assert.equal(okA.estado.storyboard.aprobado, true);
  assert.equal(okA.estado.paso, 4);
});

test("P-5: un guion nuevo invalida el storyboard aprobado", () => {
  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  estudio.guardarStoryboard(tmp, [{ toma: 1, prompt: "x" }]);
  estudio.aprobarStoryboard(tmp);
  const r = estudio.cargarGuion(tmp, "guion-v2.md", GUION);
  assert.equal(r.estado.storyboard.aprobado, false);
  assert.equal(r.estado.storyboard.clips.length, 0);
});

test("P-7: el conteo de lineas es el de los editores (sin linea fantasma)", () => {
  const a = estudio.analizarGuion(GUION);
  assert.equal(a.lineas, 17);
});

test("D-1: detecta el guion que ya vive en el proyecto y excluye al oficial", () => {
  const tmp = proyecto();
  fs.writeFileSync(path.join(tmp, "guion-violeta.md"), GUION, "utf8");
  fs.writeFileSync(path.join(tmp, "notas.md"), "# Notas sin tomas\n", "utf8");
  const d = estudio.detectarGuiones(tmp);
  assert.equal(d.ok, true);
  assert.equal(d.candidatos.length, 1);
  assert.equal(d.candidatos[0].archivo, "guion-violeta.md");
  estudio.cargarGuion(tmp, "guion.md", GUION);
  const d2 = estudio.detectarGuiones(tmp);
  assert.ok(!d2.candidatos.some((c) => c.archivo.startsWith("guion-oficial")));
});

test("D-2: usar el archivo detectado lo vuelve guion oficial, sin salir del proyecto", () => {
  const tmp = proyecto();
  fs.writeFileSync(path.join(tmp, "guion-violeta.md"), GUION, "utf8");
  const r = estudio.usarArchivoComoGuion(tmp, "guion-violeta.md");
  assert.equal(r.ok, true);
  assert.equal(r.guion.analisis.totalTomas, 3);
  const malo = estudio.usarArchivoComoGuion(tmp, "../fuera.md");
  assert.equal(malo.ok, false);
  const falta = estudio.usarArchivoComoGuion(tmp, "no-existe.md");
  assert.equal(falta.ok, false);
});

test("P-6: el resumen calcula el costo con la tarifa de la calidad", () => {  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  estudio.guardarStoryboard(tmp, [
    { toma: 1, prompt: "a", duracion: 10 },
    { toma: 2, prompt: "b", duracion: 10 },
  ]);
  const r = estudio.resumen(tmp);
  assert.equal(r.costoEstimado.segundos, 20);
  assert.equal(r.costoEstimado.total, 2);
  estudio.guardarAjustes(tmp, { calidad: "1080p" });
  const r2 = estudio.resumen(tmp);
  assert.equal(r2.costoEstimado.total, 3);
});

test("P-8: la biblia y el storyboard conservan descripcion en espanol y las imagenes se fusionan sin tocar el texto", () => {
  const tmp = proyecto();
  estudio.cargarGuion(tmp, "guion.md", GUION);
  estudio.guardarBiblia(tmp,
    [{ nombre: "Ana", descripcion: "Niña de 8 años, pelo rizado.", bloque: "ANA — fixed block", retrato: "" }],
    [{ nombre: "Casa", descripcion: "Casa de barrio, tarde.", bloque: "HOUSE — fixed block", referencia: "" }]);
  const r1 = estudio.guardarRetratos(tmp, { Ana: "C:/proyecto/retrato-ana.png" }, { Casa: "C:/proyecto/casa.png" });
  assert.equal(r1.ok, true);
  assert.equal(r1.estado.biblia[0].retrato, "C:/proyecto/retrato-ana.png");
  assert.equal(r1.estado.biblia[0].descripcion, "Niña de 8 años, pelo rizado.");
  assert.equal(r1.estado.locaciones[0].referencia, "C:/proyecto/casa.png");
  estudio.guardarStoryboard(tmp, [{ toma: 1, prompt: "p", descripcion: "Ana juega en la calle.", duracion: 10, modo: "DIRECTA" }]);
  const r2 = estudio.guardarFotogramas(tmp, { 0: "C:/proyecto/fotograma-1.png" });
  assert.equal(r2.estado.storyboard.clips[0].fotograma, "C:/proyecto/fotograma-1.png");
  assert.equal(r2.estado.storyboard.clips[0].descripcion, "Ana juega en la calle.");
});

test("P-9: empezar de cero borra solo el estado y la copia del guion oficial; el guion del usuario queda intacto", () => {
  const tmp = proyecto();
  fs.writeFileSync(path.join(tmp, "mi-guion.md"), GUION, "utf8");
  estudio.usarArchivoComoGuion(tmp, "mi-guion.md");
  estudio.guardarBiblia(tmp, [{ nombre: "Ana", bloque: "b" }], []);
  assert.equal(fs.existsSync(path.join(tmp, "guion-oficial.md")), true);
  const r = estudio.reiniciarEstudio(tmp);
  assert.equal(r.ok, true);
  assert.equal(r.estado.guion, null);
  assert.deepEqual(r.estado.biblia, []);
  assert.equal(fs.existsSync(path.join(tmp, ".editcore", "estudio.json")), false);
  assert.equal(fs.existsSync(path.join(tmp, "guion-oficial.md")), false);
  assert.equal(fs.existsSync(path.join(tmp, "mi-guion.md")), true);
});

test("P-10: la identidad de cine sobrevive a empezar de cero (el ruteo no depende del estado)", () => {
  const tmp = proyecto();
  assert.equal(estudio.esProyectoCine(tmp), false);
  fs.writeFileSync(path.join(tmp, "mi-guion.md"), GUION, "utf8");
  estudio.usarArchivoComoGuion(tmp, "mi-guion.md");
  assert.equal(estudio.esProyectoCine(tmp), true);
  estudio.reiniciarEstudio(tmp);
  assert.equal(estudio.esProyectoCine(tmp), true);
  assert.equal(estudio.resumen(tmp).esCine, true);
  const limpio = proyecto();
  assert.equal(estudio.resumen(limpio).esCine, false);
});

test("P-11: la foto subida por el usuario valida su extension y gana un nombre unico y seguro", () => {
  assert.equal(estudio.extensionFotoValida("JPG"), "jpg");
  assert.equal(estudio.extensionFotoValida(".webp"), "webp");
  assert.equal(estudio.extensionFotoValida("gif"), "");
  assert.equal(estudio.extensionFotoValida(""), "");
  const n = estudio.nombreFotoSubida("Javier niño", "jpg", 1733000000000);
  assert.equal(n, "subida-javier-nino-1733000000000.jpg");
  assert.equal(estudio.nombreFotoSubida("../../etc", "png", 5), "subida-etc-5.png");
});

test("P-12: guardarFotogramas anota con que foto de la biblia se hizo cada fotograma (procedencia para detectar cambios)", () => {
  const dir = proyecto();
  estudio.cargarGuion(dir, "# Guion\n\n## Toma 1\nHola.");
  estudio.guardarBiblia(dir, [{ nombre: "Ana", bloque: "Ana block" }], []);
  estudio.guardarStoryboard(dir, [{ toma: 1, descripcion: "Ana camina", prompt: "Ana walks", duracion: 10, modo: "DIRECTA" }]);
  const r = estudio.guardarFotogramas(dir, { 0: "public/assets/f1.png" }, { 0: "public/assets/retrato-ana.png" });
  assert.equal(r.ok, true);
  const e = estudio.leerEstado(dir);
  assert.equal(e.storyboard.clips[0].fotograma, "public/assets/f1.png");
  assert.equal(e.storyboard.clips[0].fotogramaRef, "public/assets/retrato-ana.png");
});

test("P-13: el error de un fotograma que no salio queda anotado en su clip y se borra cuando el fotograma llega", () => {
  const dir = proyecto();
  estudio.cargarGuion(dir, "# Guion\n\n## Toma 1\nHola.");
  estudio.guardarStoryboard(dir, [{ toma: 1, descripcion: "Escena dificil", prompt: "hard scene", duracion: 10, modo: "IMPLICACION" }]);
  estudio.guardarFotogramas(dir, {}, {}, { 0: "fal rechazo la escena / respaldo tambien" });
  let e = estudio.leerEstado(dir);
  assert.ok(!e.storyboard.clips[0].fotograma, "sin fotograma tras el error");
  assert.ok(String(e.storyboard.clips[0].fotogramaError).includes("fal rechazo"));
  estudio.guardarFotogramas(dir, { 0: "public/assets/f-ok.png" }, { 0: "v2|implicacion" });
  e = estudio.leerEstado(dir);
  assert.equal(e.storyboard.clips[0].fotograma, "public/assets/f-ok.png");
  assert.equal(e.storyboard.clips[0].fotogramaError, undefined);
});

test("P-14: el video producido de un clip queda anotado en su tarjeta", () => {
  const dir = proyecto();
  estudio.cargarGuion(dir, "# Guion\n\n## Toma 1\nHola.");
  estudio.guardarStoryboard(dir, [{ toma: 1, descripcion: "Escena", prompt: "scene", duracion: 10, modo: "DIRECTA" }]);
  const r = estudio.guardarVideoClip(dir, 0, "D:/proyecto/public/assets/video-clip.mp4");
  assert.equal(r.ok, true);
  const e = estudio.leerEstado(dir);
  assert.equal(e.storyboard.clips[0].video, "D:/proyecto/public/assets/video-clip.mp4");
  assert.equal(estudio.guardarVideoClip(dir, 9, "x.mp4").ok, false);
});

test("P-15: la direccion de casting vive en los ajustes, trae la de Luis por defecto y se puede cambiar por proyecto", () => {
  const dir = proyecto();
  let e = estudio.leerEstado(dir);
  assert.ok(String(e.ajustes.casting).includes("Sinaloa"), "sin direccion escrita, el generador rellena el look con su estereotipo");
  estudio.guardarAjustes(dir, { casting: "Japanese, Tokyo, natural features." });
  e = estudio.leerEstado(dir);
  assert.equal(e.ajustes.casting, "Japanese, Tokyo, natural features.");
});

test("P-16: el estilo visual es un ajuste del proyecto (real por defecto) y solo acepta los estilos definidos", () => {
  const dir = proyecto();
  let e = estudio.leerEstado(dir);
  assert.equal(e.ajustes.estilo, "real");
  estudio.guardarAjustes(dir, { estilo: "animado" });
  e = estudio.leerEstado(dir);
  assert.equal(e.ajustes.estilo, "animado");
  estudio.guardarAjustes(dir, { estilo: "inventado" });
  e = estudio.leerEstado(dir);
  assert.equal(e.ajustes.estilo, "animado", "un estilo fuera de la lista no entra");
});

test("P-17: la hoja de personaje queda guardada en la tarjeta de su personaje", () => {
  const dir = proyecto();
  estudio.guardarBiblia(dir, [{ nombre: "Heroe", descripcion: "El heroe", bloque: "hero block" }], []);
  const r = estudio.guardarHoja(dir, "Heroe", "public/assets/hoja-heroe.png");
  assert.equal(r.ok, true);
  const e = estudio.leerEstado(dir);
  assert.equal(e.biblia[0].hoja, "public/assets/hoja-heroe.png");
  assert.equal(estudio.guardarHoja(dir, "Nadie", "x.png").ok, false);
});
