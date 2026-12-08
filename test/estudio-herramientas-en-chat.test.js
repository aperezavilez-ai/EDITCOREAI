"use strict";

// [BATERIA HERRAMIENTAS DEL ESTUDIO EN EL CHAT, 2026-12-02]
// El defecto juzgado en vivo por Luis: el director respondio «No
// dispongo de una herramienta llamada estudio_anotar en mi
// entorno». Las 11 herramientas del estudio existian en el
// dispatcher de capacidades, pero el chat no se alimenta de ese
// registro: el kernel envia tools.getToolDefinitions() y ejecuta
// por tools.execute() — y ahi las del estudio no estaban ni en
// las definiciones (CAPABILITY_PORTED_TOOLS) ni en los cases.
// Esta bateria corre LA FORMA EXACTA DE PRODUCCION del chat:
//  HC-1: getToolDefinitions (lo que el kernel manda al modelo)
//        incluye las 11 estudio_* con su esquema.
//  HC-2: execute() despacha el flujo real del director: biblia,
//        storyboard y la anotacion del fotograma en su clip,
//        verificado en el estudio.json del disco.
//  HC-3: sin modo escritura, una escritura del estudio se niega.
//  HC-4: la poda del modelo propio (CORE_NEXUS_TOOLS en el
//        adaptador) trae las del estudio CUANDO el proyecto es de
//        cine (marcador .editcore/cine.json): el director las
//        necesita todas y la dieta del modelo propio no paga su
//        costo en proyectos que no son de cine.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const tools = require("../runtime/tools/tools");

const LAS_15 = [
  "estudio_estado", "estudio_contenido", "estudio_leer_guion",
  "estudio_cargar_guion", "estudio_guardar_biblia", "estudio_guardar_ajustes",
  "estudio_registrar_foto", "estudio_guardar_storyboard", "estudio_aprobar_storyboard",
  "estudio_anotar", "estudio_montar", "estudio_verificar_activos", "estudio_reparar_referencias",
  "estudio_componer_fotograma", "estudio_pase_identidad",
];

test("HC-1: las definiciones que el chat envia al modelo incluyen las 15 del estudio", () => {
  const defs = tools.getToolDefinitions({ allowWrite: true, isFullAccess: true }) || [];
  const porNombre = new Map(defs.map((d) => [d?.function?.name, d?.function]));
  for (const nombre of LAS_15) {
    const f = porNombre.get(nombre);
    assert.ok(f, `falta la definicion de ${nombre} en getToolDefinitions`);
    assert.ok(f.parameters && typeof f.parameters === "object", `${nombre} sin esquema de parametros`);
    assert.ok(String(f.description || "").length > 10, `${nombre} sin descripcion`);
  }
});

test("HC-2: execute() anota el fotograma en su clip, como hara el director", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-hc-"));
  try {
    const biblia = await tools.execute("estudio_guardar_biblia", {
      personajes: [{ nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "10-year-old boy." }],
      locaciones: [{ nombre: "La calle", descripcion: "Calle del barrio.", bloque: "residential street" }],
    }, root, true, {});
    assert.equal(biblia.ok, true, JSON.stringify(biblia).slice(0, 200));

    const sb = await tools.execute("estudio_guardar_storyboard", {
      clips: [{ toma: 1, descripcion: "Javier juega a la pelota.", prompt: "kids playing ball", duracion: 10, modo: "DIRECTA" }],
    }, root, true, {});
    assert.equal(sb.ok, true, JSON.stringify(sb).slice(0, 200));

    const rutaFotograma = path.join(root, "public", "assets", "frame-1.png");
    const nota = await tools.execute("estudio_anotar", {
      fotogramas: { 0: rutaFotograma },
      fotogramasRef: { 0: "v2|hoja-javier.png|placa-calle.jpg" },
    }, root, true, {});
    assert.equal(nota.ok, true, JSON.stringify(nota).slice(0, 200));

    const estado = JSON.parse(fs.readFileSync(path.join(root, ".editcore", "estudio.json"), "utf8"));
    assert.equal(estado.storyboard.clips[0].fotograma, rutaFotograma);
    assert.ok(String(estado.storyboard.clips[0].fotogramaRef || "").startsWith("v2|"));

    const resumen = await tools.execute("estudio_estado", {}, root, true, {});
    assert.equal(resumen.ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("HC-3: sin modo escritura, estudio_anotar se niega", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "editcore-hc-"));
  try {
    const r = await tools.execute("estudio_anotar", { fotogramas: { 0: "x.png" } }, root, false, {});
    assert.equal(r.ok, false);
    assert.match(r.error || "", /requiere modo escritura/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("HC-4: el nucleo del modelo propio suma las del estudio solo en proyectos de cine", () => {
  const fuente = fs.readFileSync(path.join(__dirname, "..", "runtime", "tools", "nuevo", "adaptador.js"), "utf8");
  const inicio = fuente.indexOf("CORE_NEXUS_TOOLS");
  assert.ok(inicio >= 0, "no se encontro CORE_NEXUS_TOOLS en el adaptador");
  const fin = fuente.indexOf("commit", inicio);
  const bloque = fuente.slice(inicio, fin > inicio ? fin : inicio + 6000);
  assert.ok(bloque.includes("cine.json"), "la suma del estudio al nucleo Nexus no esta condicionada al marcador de cine");
  assert.ok(bloque.includes("CORE_NEXUS_TOOLS.add"), "las del estudio no se suman al nucleo con .add condicional");
  for (const nombre of LAS_15) {
    assert.ok(bloque.includes(`"${nombre}"`), `${nombre} fuera de la suma condicional: la poda lo dejaria invisible en cine`);
  }
});
