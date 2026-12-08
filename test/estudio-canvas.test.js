// Bateria del CANVAS del estudio (Fase 1, 2026-12-04): el
// area de trabajo como grafo de nodos e hilos derivada del
// estado, con la honestidad de disco de siempre y la
// persistencia de posiciones fuera del estado de
// produccion. Sigue la forma exacta de produccion: el
// grafo sale de resumen()/construirGrafo del modulo real y
// la superficie se verifica en los archivos reales.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const estudio = require("../runtime/estudio-video.js");

function proyectoDePrueba() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-estudio-"));
  fs.mkdirSync(path.join(root, "public", "assets"), { recursive: true });
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  fs.writeFileSync(path.join(root, "public", "assets", "retrato-javier.png"), png);
  fs.writeFileSync(path.join(root, "public", "assets", "placa-calle.png"), png);
  fs.writeFileSync(path.join(root, "public", "assets", "fotograma-1.png"), png);
  const estado = {
    guion: { archivo: "guion.md", nombreOriginal: "VIOLETA.md", cargadoEn: "2026-12-04T00:00:00.000Z", analisis: { lineas: 10, totalTomas: 1, tomas: [{ numero: 1, encabezado: "Toma 1. EXT. Calle - noche", lineas: 10 }] } },
    biblia: [
      { nombre: "Javier niño", retrato: "public/assets/retrato-javier.png", hoja: "", descripcion: "Protagonista" },
      { nombre: "Naomi niña", retrato: "public/assets/retrato-naomi.png", hoja: "", descripcion: "Amiga" },
    ],
    locaciones: [
      { nombre: "Calle noche", referencia: "public/assets/placa-calle.png" },
    ],
    storyboard: {
      aprobado: true,
      aprobadoEn: null,
      clips: [
        { id: "clip-1", toma: 1, prompt: "Javier niño y Naomi niña juegan en la Calle noche", descripcion: "Plano general de la calle", fotograma: "public/assets/fotograma-1.png", video: "", duracion: 10, modo: "DIRECTA" },
        { id: "clip-2", toma: 1, prompt: "Javier niño cruza la calle", descripcion: "Cruce", fotograma: "", video: "public/assets/video-falta.mp4", duracion: 5, modo: "DIRECTA" },
      ],
    },
    ajustes: {},
    paso: 4,
  };
  fs.writeFileSync(path.join(root, ".editcore", "estudio.json"), JSON.stringify(estado, null, 2), "utf8");
  return root;
}

test("CV-1: cada clip es una cadena enlazada plan -> fotograma -> video", () => {
  const root = proyectoDePrueba();
  const grafo = estudio.construirGrafo(root, estudio.leerEstado(root));
  const porTipo = (t) => grafo.nodos.filter((n) => n.tipo === t);
  assert.equal(porTipo("guion").length, 1);
  // El ciclo de Luis: desglose (el fragmento a producir)
  // y plan de trabajo aprobado son nodos propios.
  assert.equal(porTipo("desglose").length, 1);
  assert.ok(porTipo("desglose")[0].sub.includes("1 tomas"));
  assert.ok(porTipo("desglose")[0].sub.includes("Toma 1"));
  assert.equal(porTipo("aprobacion").length, 1);
  assert.equal(porTipo("aprobacion")[0].aprobado, true);
  assert.equal(porTipo("personaje").length, 2);
  assert.equal(porTipo("locacion").length, 1);
  assert.equal(porTipo("plan").length, 2);
  assert.equal(porTipo("foto").length, 2);
  assert.equal(porTipo("video").length, 2);
  assert.deepEqual(porTipo("plan").map((n) => n.titulo), ["T01-C01", "T01-C02"]);
  // El plan lleva la descripcion legible y el prompt: es
  // el documento del que nace la cadena.
  assert.ok(porTipo("plan")[0].sub.includes("Plano general"));
  assert.ok(porTipo("plan")[0].prompt.includes("Javier niño"));
  const aristas = grafo.aristas.map((a) => `${a.de}->${a.a}:${a.tipo}`);
  // El plan cuelga de sus personajes y su locacion.
  assert.ok(aristas.includes("plan:0->per:Javier niño:personaje"));
  assert.ok(aristas.includes("plan:0->per:Naomi niña:personaje"));
  assert.ok(aristas.includes("plan:0->loc:Calle noche:locacion"));
  // La cadena de produccion y la secuencia narrativa.
  assert.ok(aristas.includes("foto:0->plan:0:produce"));
  assert.ok(aristas.includes("video:0->foto:0:produce"));
  assert.ok(aristas.includes("plan:1->plan:0:secuencia"));
  // El ciclo enlazado: desglose del guion, aprobacion del
  // desglose y la primera cadena cuelga de la aprobacion.
  assert.ok(aristas.includes("desglose->guion:secuencia"));
  assert.ok(aristas.includes("aprobacion->desglose:secuencia"));
  assert.ok(aristas.includes("plan:0->aprobacion:secuencia"));
});

test("CV-8: el texto no se encima y el video se descarga desde su nodo", () => {
  const css = leer("styles.css");
  // El marcador sin foto es un bloque normal dentro del
  // nodo del canvas, no el absolute del tablero.
  assert.ok(css.includes(".nodo-canvas .lienzo-sin-foto { position: static;"), "el marcador sin foto volvio a salirse de su caja en el canvas");
  // La descripcion del plan se lee entera, sin recorte.
  assert.ok(css.includes(".nodo-plan-texto"), "falta el estilo de documento del plan");
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes("nodo-descargar"), "el nodo de video no trae su boton Descargar");
  assert.ok(renderer.includes("nodo-doc-texto"), "el desglose no se pinta como documento");
});

test("CV-2: cada eslabon declara la verdad del disco, no la del papel", () => {
  const root = proyectoDePrueba();
  const grafo = estudio.construirGrafo(root, estudio.leerEstado(root));
  const naomi = grafo.nodos.find((n) => n.id === "per:Naomi niña");
  assert.equal(naomi.imgEnDisco, "no-esta-en-el-disco");
  const foto0 = grafo.nodos.find((n) => n.id === "foto:0");
  assert.equal(foto0.imgEnDisco, "ok");
  const foto1 = grafo.nodos.find((n) => n.id === "foto:1");
  assert.equal(foto1.imgEnDisco, "sin-registrar");
  const video1 = grafo.nodos.find((n) => n.id === "video:1");
  assert.equal(video1.videoEnDisco, "no-esta-en-el-disco");
});

test("CV-3: las posiciones del canvas persisten fuera del estado y leen con tolerancia", () => {
  const root = proyectoDePrueba();
  const vacio = estudio.leerCanvas(root);
  assert.deepEqual(vacio, { posiciones: {}, vista: { zoom: 1, panX: 0, panY: 0 } });
  estudio.guardarCanvas(root, { posiciones: { "clip:0": { x: 700, y: 90 } }, vista: { zoom: 9, panX: 12, panY: -4 } });
  const leido = estudio.leerCanvas(root);
  assert.deepEqual(leido.posiciones["clip:0"], { x: 700, y: 90 });
  assert.equal(leido.vista.zoom, 2);
  assert.equal(leido.vista.panX, 12);
  // El estado de produccion no se toco: mover nodos no es producir.
  const estado = estudio.leerEstado(root);
  assert.equal(estado.storyboard.clips.length, 2);
  fs.writeFileSync(path.join(root, ".editcore", "canvas.json"), "{roto", "utf8");
  assert.deepEqual(estudio.leerCanvas(root), { posiciones: {}, vista: { zoom: 1, panX: 0, panY: 0 } });
});

test("CV-4: resumen() entrega el grafo junto al estado", () => {
  const root = proyectoDePrueba();
  const r = estudio.resumen(root);
  assert.equal(r.ok, true);
  assert.ok(r.grafo && Array.isArray(r.grafo.nodos) && Array.isArray(r.grafo.aristas));
  assert.equal(r.grafo.nodos.filter((n) => n.tipo === "plan").length, 2);
});

test("CV-5: la superficie del canvas existe en html, renderer, preload y main", () => {
  const html = leer("index.html");
  assert.ok(html.includes('id="estudioCanvasWrap"'), "falta el contenedor del canvas");
  assert.ok(html.includes('id="estudioCanvasMundo"'), "falta el mundo del canvas");
  assert.ok(html.includes('id="estudioCanvasHilos"'), "faltan los hilos del canvas");
  assert.ok(html.includes('id="estudioVistaCanvasBtn"'), "falta el boton de vista Canvas");
  assert.ok(html.includes('id="estudioVistaTableroBtn"'), "falta el boton de vista Tablero");
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes("function renderCanvasEstudio"), "falta renderCanvasEstudio");
  assert.ok(renderer.includes("function estudioFijarVista"), "falta estudioFijarVista");
  assert.ok(renderer.includes("renderCanvasEstudio(r);"), "el tablero no refresca el canvas");
  const preload = leer("preload.js");
  assert.ok(preload.includes('invoke("estudio:canvas-leer"'), "preload no expone leerCanvas");
  assert.ok(preload.includes('invoke("estudio:canvas-guardar"'), "preload no expone guardarCanvas");
  const main = leer("main.js");
  assert.ok(main.includes('"estudio:canvas-leer"'), "main no registra estudio:canvas-leer");
  assert.ok(main.includes('"estudio:canvas-guardar"'), "main no registra estudio:canvas-guardar");
  assert.ok(renderer.includes("function estudioEncajarCanvas"), "falta el encaje inicial del canvas");
});

test("CV-7: ningun control del area de trabajo flota sobre otro (sin encimados)", () => {
  const css = leer("styles.css");
  const bloque = (selector) => {
    const i = css.indexOf(`${selector} {`);
    assert.ok(i >= 0, `falta la regla ${selector}`);
    return css.slice(i, css.indexOf("}", i));
  };
  // Luis lo detecto en vivo: la barra superior flotante
  // tapaba los botones Canvas/Tablero y las pildoras
  // flotantes tapaban el pie del canvas. Cada control
  // tiene su fila en el flujo.
  for (const sel of [".estudio-canvas-top", ".estudio-pildoras", ".estudio-nuevo-flotante"]) {
    assert.ok(!/position:\s*absolute/.test(bloque(sel)), `${sel} volvio a flotar sobre el area de trabajo`);
  }
  const html = leer("index.html");
  assert.ok(!html.includes('class="estudio-canvas-ayuda"'), "la ayuda absoluta dentro del lienzo volvio");
  assert.ok(html.includes("estudio-canvas-ayuda-txt"), "la ayuda no vive en la fila de vista");
});

test("CV-6: la disposicion de nacimiento es horizontal, como la leyo Luis en Buzzy", () => {
  const root = proyectoDePrueba();
  const grafo = estudio.construirGrafo(root, estudio.leerEstado(root));
  const personajes = grafo.nodos.filter((n) => n.tipo === "personaje");
  // Los personajes forman una FILA: misma y, x creciente.
  assert.equal(personajes[0].y, personajes[1].y);
  assert.ok(personajes[1].x > personajes[0].x, "los personajes no avanzan a la derecha");
  const loc = grafo.nodos.find((n) => n.tipo === "locacion");
  // El ciclo de Luis, en orden de filas: guion+desglose,
  // personajes, locaciones+aprobacion, cadenas.
  const guion = grafo.nodos.find((n) => n.tipo === "guion");
  const desglose = grafo.nodos.find((n) => n.tipo === "desglose");
  assert.equal(desglose.y, guion.y, "el desglose no va junto al guion");
  assert.ok(desglose.x > guion.x, "el desglose no va tras el guion");
  assert.ok(personajes[0].y > desglose.y, "los personajes no van tras el desglose");
  assert.ok(loc.y > personajes[0].y, "las locaciones no van tras los personajes");
  const aprobacion = grafo.nodos.find((n) => n.tipo === "aprobacion");
  assert.equal(aprobacion.y, loc.y, "el plan de trabajo no va con las locaciones");
  // Cada cadena vive en su fila, debajo de todo el ciclo:
  // plan a la izquierda, fotograma al centro, video a la
  // derecha; la cadena siguiente baja una fila.
  const plan0 = grafo.nodos.find((n) => n.id === "plan:0");
  const foto0 = grafo.nodos.find((n) => n.id === "foto:0");
  const video0 = grafo.nodos.find((n) => n.id === "video:0");
  const plan1 = grafo.nodos.find((n) => n.id === "plan:1");
  assert.ok(plan0.y > loc.y, "las cadenas van debajo de las locaciones");
  assert.equal(foto0.y, plan0.y);
  assert.equal(video0.y, plan0.y);
  assert.ok(foto0.x > plan0.x && video0.x > foto0.x, "la cadena no fluye a la derecha");
  assert.ok(plan1.y > plan0.y && plan1.x === plan0.x, "la cadena siguiente no bajo de fila");
});
