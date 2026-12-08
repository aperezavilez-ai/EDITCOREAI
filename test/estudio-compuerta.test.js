// Bateria de la COMPUERTA DE AUTORIZACION (Fase 3,
// 2026-12-05): ningun paso pagado corre sin autorizacion
// registrada. Cotizacion determinista con motor, modelo y
// costo estimado; modo Ask exige autorizacion previa y la
// consume; modo Auto deja pasar y registra solo; la
// compuerta esta injertada en los tres caminos pagados y
// las dos herramientas nuevas estan cableadas.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const estudio = require("../runtime/estudio-video.js");

function proyectoDePrueba(ajustes = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "compuerta-estudio-"));
  fs.mkdirSync(path.join(root, "public", "assets"), { recursive: true });
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  fs.writeFileSync(path.join(root, "public", "assets", "retrato-javier.png"), png);
  fs.writeFileSync(path.join(root, "guion-oficial.md"), "Toma 1. EXT. Calle - noche\nJavier niño juega.\n", "utf8");
  const estado = {
    guion: { archivo: "guion-oficial.md", nombreOriginal: "V.md", cargadoEn: "2026-12-05T00:00:00.000Z", analisis: { lineas: 2, totalTomas: 1, tomas: [{ numero: 1, encabezado: "Toma 1. EXT. Calle - noche", lineas: 2 }] } },
    biblia: [{ nombre: "Javier niño", retrato: "public/assets/retrato-javier.png", hoja: "", descripcion: "Protagonista" }],
    locaciones: [],
    storyboard: {
      aprobado: true,
      aprobadoEn: null,
      clips: [
        { id: "clip-1", toma: 1, prompt: "Javier niño en la calle", descripcion: "Javier niño juega en la calle", fotograma: "", video: "", duracion: 10, modo: "DIRECTA" },
      ],
    },
    ajustes: { calidad: "720p", ...ajustes },
    paso: 4,
  };
  estudio.guardarEstado(root, estado);
  return root;
}

test("CP-1: la cotizacion declara motor, modelo y costo por paso", () => {
  const root = proyectoDePrueba();
  const estado = estudio.leerEstado(root);
  const cot = estudio.cotizarClip(root, estado, 0);
  assert.equal(cot.pasos.length, 2);
  const foto = cot.pasos.find((p) => p.paso === "fotograma");
  assert.equal(foto.motor, "fal");
  const video = cot.pasos.find((p) => p.paso === "video");
  assert.equal(video.motor, "Buzzy");
  assert.equal(video.creditosEstimados, 224, "10 s a 22.4 creditos/s (720p) = 224 creditos estimados");
  assert.ok(video.costo.includes("estimado"), "el costo se declara estimado, no exacto");
});

test("CP-7: la cotizacion topa la duracion al maximo real del modelo (correccion en vivo 2026-12-05)", () => {
  const root = proyectoDePrueba();
  // Un guion cuyo dialogo de toma pide ~45 s: la primera
  // cotizacion en vivo cobro 43 s por clip (~963 creditos),
  // un costo que la generacion real jamas pediria.
  const frase = "JAVIER NIÑO: " + Array.from({ length: 18 }, (_, k) => `palabra${k}`).join(" ");
  const guion = "Toma 1. EXT. Calle - noche\n" + Array.from({ length: 6 }, () => frase).join("\n") + "\n";
  fs.writeFileSync(path.join(root, "guion-oficial.md"), guion, "utf8");
  const estado = estudio.leerEstado(root);
  const cot = estudio.cotizarClip(root, estado, 0);
  const video = cot.pasos.find((p) => p.paso === "video");
  assert.ok(video.duracionSugerida > 15, `la sugerida conserva la necesidad del dialogo (${video.duracionSugerida} s)`);
  assert.equal(video.duracion, 15, "la cotizacion usa el maximo del modelo, no la sugerida inflada");
  assert.equal(video.creditosEstimados, 336, "15 s a 22.4 creditos/s = 336, no ~963");
  assert.ok(video.notaDuracion.includes("supera el maximo"), "la nota declara el tope y su razon");
});

test("CP-2: en Ask sin autorizacion la compuerta niega y trae la cotizacion", () => {
  const root = proyectoDePrueba();
  const v = estudio.verificarCompuerta(root, { indice: 0, paso: "video" });
  assert.equal(v.permitido, false);
  assert.equal(v.modo, "ask");
  assert.ok(v.error.includes("COMPUERTA DE AUTORIZACION"), "la negativa se declara como compuerta, no como error generico");
  assert.ok(v.cotizacion, "la negativa trae la cotizacion para presentarla");
});

test("CP-3: la autorizacion registrada deja pasar UNA vez y se consume", () => {
  const root = proyectoDePrueba();
  estudio.registrarAutorizacion(root, { indice: 0, paso: "video", motor: "Buzzy", modelo: "Seedance 2.0", costoDeclarado: "≈ 224 creditos" });
  const v1 = estudio.verificarCompuerta(root, { indice: 0, paso: "video" });
  assert.equal(v1.permitido, true);
  const v2 = estudio.verificarCompuerta(root, { indice: 0, paso: "video" });
  assert.equal(v2.permitido, false, "la misma autorizacion no puede pagar dos veces");
  const vFoto = estudio.verificarCompuerta(root, { indice: 0, paso: "fotograma" });
  assert.equal(vFoto.permitido, false, "la autorizacion de video no cubre el fotograma: es por paso");
});

test("CP-4: en Auto la compuerta deja pasar y registra la autorizacion automatica", () => {
  const root = proyectoDePrueba({ modoAutorizacion: "auto" });
  const v = estudio.verificarCompuerta(root, { indice: 0, paso: "fotograma" });
  assert.equal(v.permitido, true);
  assert.equal(v.modo, "auto");
  const estado = estudio.leerEstado(root);
  const auto = (estado.autorizaciones || []).find((a) => a.paso === "fotograma");
  assert.ok(auto, "la autorizacion automatica quedo registrada");
  assert.equal(auto.modo, "auto");
});

test("CP-5: la compuerta esta injertada en los tres caminos pagados", () => {
  const tools = leer("runtime/estudio-tools.js");
  assert.ok(tools.includes('estudio.verificarCompuerta(root, { indice, paso: "fotograma" })'), "componer/pase sin compuerta");
  assert.ok(tools.includes('estudio.verificarCompuerta(root, { indice, paso: "video" })'), "el video de Buzzy sin compuerta");
  assert.ok(tools.includes("desdeComponer: true"), "el pase dentro de componer cobraria la compuerta dos veces");
});

test("CP-6: cotizar y autorizar estan cableadas en las superficies", () => {
  const tools = leer("runtime/estudio-tools.js");
  assert.ok(tools.includes('name: "estudio_cotizar"'), "estudio_cotizar no esta registrada");
  assert.ok(tools.includes('name: "estudio_autorizar"'), "estudio_autorizar no esta registrada");
  const toolsJs = leer("runtime/tools/tools.js");
  assert.ok(toolsJs.includes('case "estudio_cotizar"'), "cotizar sin case de lectura");
  assert.ok(toolsJs.includes('case "estudio_autorizar"'), "autorizar sin case de escritura");
  const classify = leer("runtime/tools/classify.js");
  const listaLectura = classify.slice(classify.indexOf("Las lecturas del estudio"), classify.indexOf("mcp_list_tools"));
  assert.ok(listaLectura.includes('"estudio_cotizar"'), "cotizar fuera de las lecturas");
  assert.ok(!listaLectura.includes('"estudio_autorizar"'), "autorizar NO es lectura: muta el estado");
  assert.ok(leer("runtime/tools/nuevo/adaptador.js").includes('"estudio_cotizar"'), "cotizar fuera de la compuerta Nexus");
  assert.ok(leer("runtime/tools/nuevo/adaptador.js").includes('"estudio_autorizar"'), "autorizar fuera de la compuerta Nexus");
});
