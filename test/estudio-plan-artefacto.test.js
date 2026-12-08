// Bateria del PLAN COMO ARTEFACTO (Fase 2, 2026-12-04): el
// plan de cada plano se genera en codigo desde el
// storyboard y el guion oficial, con dialogo verbatim,
// huecos declarados (nunca inventados), duracion sugerida
// con su razon, pendientes que viajan del plano anterior
// y su cable en las cuatro superficies de herramientas.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const estudio = require("../runtime/estudio-video.js");

function proyectoDePrueba() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "plan-estudio-"));
  fs.mkdirSync(path.join(root, "public", "assets"), { recursive: true });
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  fs.writeFileSync(path.join(root, "public", "assets", "retrato-javier.png"), png);
  fs.writeFileSync(path.join(root, "public", "assets", "placa-calle.png"), png);
  const guion = [
    "Toma 1. EXT. Calle - noche",
    "Javier niño y Naomi niña juegan en la calle.",
    "JAVIER NIÑO: ¡Mira, Naomi, ya aprendí a andar en bici sin manos!",
    "Naomi niña",
    "¡No te vayas a caer, Javier!",
    "",
    "Toma 2. INT. Casa - dia",
    "Javier niño entra a la casa.",
  ].join("\n");
  fs.writeFileSync(path.join(root, "guion-oficial.md"), guion, "utf8");
  const estado = {
    guion: { archivo: "guion-oficial.md", nombreOriginal: "VIOLETA.md", cargadoEn: "2026-12-04T00:00:00.000Z", analisis: { lineas: 8, totalTomas: 2, tomas: [{ numero: 1, encabezado: "Toma 1. EXT. Calle - noche", lineas: 6 }, { numero: 2, encabezado: "Toma 2. INT. Casa - dia", lineas: 2 }] } },
    biblia: [
      { nombre: "Javier niño", retrato: "public/assets/retrato-javier.png", hoja: "", descripcion: "Protagonista" },
      { nombre: "Naomi niña", retrato: "", hoja: "", descripcion: "Amiga" },
    ],
    locaciones: [{ nombre: "Calle noche", referencia: "public/assets/placa-calle.png" }],
    storyboard: {
      aprobado: true,
      aprobadoEn: null,
      clips: [
        { id: "clip-1", toma: 1, prompt: "Javier niño y Naomi niña en la Calle noche, primer plano, se escucha musica de fondo", descripcion: "Los niños juegan en la calle", fotograma: "", video: "", duracion: 5, modo: "DIRECTA" },
        { id: "clip-2", toma: 1, prompt: "Javier niño cruza la Calle noche", descripcion: "Cruce de calle", fotograma: "", video: "", duracion: 5, modo: "DIRECTA" },
      ],
    },
    ajustes: {},
    paso: 4,
  };
  estudio.guardarEstado(root, estado);
  return root;
}

test("PA-1: el plan se deriva con dialogo verbatim, referencias y duracion con razon", () => {
  const root = proyectoDePrueba();
  const r = estudio.generarPlanes(root, {});
  assert.equal(r.ok, true);
  assert.equal(r.generados, 2);
  const estado = estudio.leerEstado(root);
  const plan = estado.storyboard.clips[0].plan;
  assert.equal(plan.codigo, "T01-C01");
  assert.equal(plan.dialogo.length, 2, "deben extraerse las dos lineas verbatim de la toma");
  assert.equal(plan.dialogo[0].personaje, "Javier niño");
  assert.ok(plan.dialogo[0].linea.includes("andar en bici sin manos"), "la linea es la del guion, palabra por palabra");
  assert.equal(plan.dialogo[1].personaje, "Naomi niña");
  assert.equal(plan.referencias.personajes.length, 2);
  assert.equal(plan.referencias.personajes[0].enDisco, "ok");
  assert.equal(plan.referencias.locacion.nombre, "Calle noche");
  assert.ok(plan.duracionSugerida >= 7, "la duracion sugerida debe dar cabida al dialogo completo");
  assert.ok(plan.razonDuracion.includes("dialogo"), "la razon de la duracion se declara");
  assert.ok(plan.limites.includes("no garantiza"), "el plan declara sus limites");
  assert.ok(plan.revisionPosterior.length >= 5, "la lista de revision posterior viene en el plan");
});

test("PA-2: encuadre y sonido se derivan si el texto los trae; si no, se declaran no especificados", () => {
  const root = proyectoDePrueba();
  estudio.generarPlanes(root, {});
  const estado = estudio.leerEstado(root);
  const plan1 = estado.storyboard.clips[0].plan;
  assert.equal(plan1.encuadre.toLowerCase(), "primer plano");
  assert.ok(plan1.sonido.toLowerCase().includes("musica"), "el sonido se deriva del texto del clip");
  const plan2 = estado.storyboard.clips[1].plan;
  assert.equal(plan2.encuadre, "");
  assert.ok(plan2.noEspecificado.some((n) => n.startsWith("encuadre")), "el hueco de encuadre se declara, no se inventa");
  assert.ok(plan2.noEspecificado.some((n) => n.startsWith("sonido")), "el hueco de sonido se declara, no se inventa");
});

test("PA-3: los pendientes de la revision anterior viajan al plan siguiente", () => {
  const root = proyectoDePrueba();
  const estado = estudio.leerEstado(root);
  estado.storyboard.clips[0].revision = { pendientes: ["La continuidad de Javier sentado sigue pendiente"] };
  estudio.guardarEstado(root, estado);
  estudio.generarPlanes(root, {});
  const plan2 = estudio.leerEstado(root).storyboard.clips[1].plan;
  assert.deepEqual(plan2.pendientes, ["La continuidad de Javier sentado sigue pendiente"]);
});

test("PA-4: el nodo plan del canvas lleva el resumen del plan generado", () => {
  const root = proyectoDePrueba();
  estudio.generarPlanes(root, {});
  const estado = estudio.leerEstado(root);
  const grafo = estudio.construirGrafo(root, estado);
  const nodoPlan = grafo.nodos.find((n) => n.id === "plan:0");
  assert.ok(nodoPlan.plan, "el nodo plan no lleva el resumen del artefacto");
  assert.equal(nodoPlan.plan.dialogo, 2);
  assert.ok(nodoPlan.plan.duracionSugerida >= 7);
});

test("PA-5: la herramienta estudio_generar_planes esta cableada en las cuatro superficies", () => {
  assert.ok(leer("runtime/estudio-tools.js").includes('name: "estudio_generar_planes"'), "no esta registrada en el dispatcher del estudio");
  assert.ok(leer("runtime/tools/tools.js").includes('case "estudio_generar_planes"'), "sin case en el ejecutor");
  assert.ok(leer("runtime/tools/tools.js").includes('"estudio_generar_planes"'), "fuera de la lista de capacidades");
  assert.ok(leer("runtime/tools/classify.js").includes('"estudio_generar_planes"'), "fuera del clasificador");
  assert.ok(leer("runtime/tools/nuevo/adaptador.js").includes('"estudio_generar_planes"'), "fuera de la compuerta Nexus");
});
