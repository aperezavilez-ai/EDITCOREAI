// Estudio de Video — Panel de Produccion (Fase A, 2026-12-01).
//
// El panel es la superficie de produccion de video de EditCoreAI:
// el usuario comun no improvisa en el chat ni corre scripts; el
// panel guarda el estado de la produccion DENTRO del proyecto
// (.editcore/estudio.json) y el guion oficial como archivo del
// proyecto. El agente hace el trabajo creativo de cada paso y
// guarda sus productos como archivos del proyecto; el panel los
// presenta editables y custodia las aprobaciones (sin storyboard
// aprobado no hay produccion: regla de Luis).
//
// Este modulo es solo disco y datos (sin Electron ni red): la
// superficie (main/preload/renderer) lo consume por IPC.
const fs = require("fs");
const path = require("path");

const ARCHIVO_ESTADO = path.join(".editcore", "estudio.json");

function rutaEstado(root) {
  return path.join(path.resolve(root || "."), ARCHIVO_ESTADO);
}

function estadoVacio() {
  return {
    version: 1,
    paso: 1,
    guion: null,
    biblia: [],
    locaciones: [],
    storyboard: { clips: [], aprobado: false, aprobadoEn: null },
    ajustes: { formato: "9:16", calidad: "720p", duracion: 10, motor: "wan", estilo: "real", casting: "Mexican mestizo from northern Mexico (Sinaloa), light-to-medium warm brown skin, natural Mexican features, photorealistic.", alcance: { tipo: "todo", desde: 0, hasta: 0 } },
  };
}

function leerEstado(root) {
  try {
    const crudo = fs.readFileSync(rutaEstado(root), "utf8");
    const parsed = JSON.parse(crudo);
    const base = estadoVacio();
    return {
      ...base,
      ...parsed,
      storyboard: { ...base.storyboard, ...(parsed.storyboard || {}) },
      ajustes: { ...base.ajustes, ...(parsed.ajustes || {}) },
      biblia: Array.isArray(parsed.biblia) ? parsed.biblia : [],
      locaciones: Array.isArray(parsed.locaciones) ? parsed.locaciones : [],
    };
  } catch {
    return estadoVacio();
  }
}

function guardarEstado(root, estado) {
  const ruta = rutaEstado(root);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, JSON.stringify(estado, null, 2), "utf8");
  return estado;
}

// Analisis determinista del guion: tomas por encabezado, INT./EXT.
// y personajes declarados. No inventa contenido creativo: solo
// estructura medible del texto que el usuario cargo.
function analizarGuion(texto) {
  const completo = String(texto || "");
  const lineas = completo.split(/\r?\n/);
  // Conteo de lineas como lo cuentan los editores: un salto al
  // final no crea una linea fantasma (587, no 588).
  const totalLineas = completo.endsWith("\n") ? lineas.length - 1 : lineas.length;
  const tomas = [];
  const locaciones = new Set();
  let actual = null;
  for (const linea of lineas) {
    const mToma = linea.match(/^\s*Toma\s+(\d+)\s*[.:\-]?\s*(.*)$/i);
    if (mToma) {
      if (actual) tomas.push(actual);
      actual = { numero: Number(mToma[1]), encabezado: linea.trim(), lineas: 0 };
      const mLoc = linea.match(/\b(INT|EXT)\.\s*([^.\n]+)/i);
      if (mLoc) locaciones.add(`${mLoc[1].toUpperCase()}. ${mLoc[2].trim()}`);
    }
    if (actual) actual.lineas += 1;
  }
  if (actual) tomas.push(actual);
  const personajes = new Set();
  const mBloque = String(texto || "").match(/Personajes:\s*\n([\s\S]*?)\n\s*\n/i);
  if (mBloque) {
    for (const nombre of mBloque[1].split(/,|\n/)) {
      const limpio = nombre.trim().replace(/\.$/, "");
      if (limpio && limpio.length <= 40) personajes.add(limpio);
    }
  }
  return {
    lineas: totalLineas,
    caracteres: completo.length,
    tomas,
    totalTomas: tomas.length,
    locacionesDetectadas: [...locaciones],
    personajesDeclarados: [...personajes],
    terminaEnFin: /\bFIN\.?\s*$/.test(String(texto || "").trim()),
  };
}

function cargarGuion(root, nombre, contenido) {
  const texto = String(contenido || "");
  if (!texto.trim()) return { ok: false, error: "El guion llego vacio." };
  const limpio = String(nombre || "guion").replace(/[^\w.\- ]+/g, "").trim() || "guion";
  const ext = path.extname(limpio) || ".md";
  const archivo = `guion-oficial${ext.toLowerCase()}`;
  const destino = path.join(path.resolve(root || "."), archivo);
  fs.writeFileSync(destino, texto, "utf8");
  marcarProyectoCine(root);
  const estado = leerEstado(root);
  estado.guion = {
    archivo,
    nombreOriginal: limpio,
    cargadoEn: new Date().toISOString(),
    analisis: analizarGuion(texto),
  };
  if (estado.paso < 2) estado.paso = 2;
  // Un guion nuevo invalida el storyboard aprobado anterior.
  estado.storyboard = { clips: [], aprobado: false, aprobadoEn: null };
  guardarEstado(root, estado);
  return { ok: true, guion: estado.guion, estado };
}

// Deteccion de guiones que YA viven en el proyecto (hueco visto
// en vivo el 2026-12-01: el proyecto tenia guion-violeta.md y el
// panel decia «no hay guion» porque nadie lo cargo por el
// panel). Un usuario comun no busca archivos: el panel detecta
// candidatos y ofrece usarlos como guion oficial con un clic.
function detectarGuiones(root) {
  const base = path.resolve(root || ".");
  let entradas = [];
  try {
    entradas = fs.readdirSync(base, { withFileTypes: true });
  } catch {
    return { ok: true, candidatos: [] };
  }
  const candidatos = [];
  for (const e of entradas) {
    if (!e.isFile()) continue;
    const nombre = e.name;
    if (/^guion-oficial\./i.test(nombre)) continue;
    if (!/\.(md|txt)$/i.test(nombre)) continue;
    let puntaje = 0;
    if (/guion|script|screenplay/i.test(nombre)) puntaje += 2;
    try {
      const cabeza = fs.readFileSync(path.join(base, nombre), "utf8").slice(0, 3000);
      if (/^\s*Toma\s+1\b/im.test(cabeza)) puntaje += 3;
      if (/Personajes\s*:/i.test(cabeza)) puntaje += 1;
    } catch { /* archivo ilegible: no candidato */ continue; }
    if (puntaje >= 2) candidatos.push({ archivo: nombre, puntaje });
  }
  candidatos.sort((a, b) => b.puntaje - a.puntaje);
  return { ok: true, candidatos };
}

function usarArchivoComoGuion(root, archivo) {
  const base = path.resolve(root || ".");
  const nombre = path.basename(String(archivo || ""));
  if (!nombre || !/\.(md|txt)$/i.test(nombre)) {
    return { ok: false, error: "Archivo no valido como guion." };
  }
  const ruta = path.join(base, nombre);
  if (!fs.existsSync(ruta)) return { ok: false, error: `No encuentro ${nombre} en el proyecto.` };
  const contenido = fs.readFileSync(ruta, "utf8");
  return cargarGuion(root, nombre, contenido);
}

function leerGuion(root) {
  const estado = leerEstado(root);
  if (!estado.guion?.archivo) return { ok: false, error: "Este proyecto aun no tiene guion oficial cargado en el panel." };
  const ruta = path.join(path.resolve(root || "."), estado.guion.archivo);
  if (!fs.existsSync(ruta)) return { ok: false, error: `El guion oficial (${estado.guion.archivo}) no esta en el proyecto.` };
  return { ok: true, texto: fs.readFileSync(ruta, "utf8"), guion: estado.guion };
}

function guardarBiblia(root, biblia, locaciones) {
  const estado = leerEstado(root);
  if (Array.isArray(biblia)) {
    estado.biblia = biblia
      .filter((p) => p && typeof p.nombre === "string" && p.nombre.trim())
      .map((p) => ({
        nombre: String(p.nombre).trim(),
        descripcion: String(p.descripcion || "").trim(),
        bloque: String(p.bloque || "").trim(),
        retrato: String(p.retrato || "").trim(),
      }));
  }
  if (Array.isArray(locaciones)) {
    estado.locaciones = locaciones
      .filter((l) => l && typeof l.nombre === "string" && l.nombre.trim())
      .map((l) => ({
        nombre: String(l.nombre).trim(),
        descripcion: String(l.descripcion || "").trim(),
        bloque: String(l.bloque || "").trim(),
        referencia: String(l.referencia || "").trim(),
      }));
  }
  if (estado.paso < 3 && (estado.biblia.length || estado.locaciones.length)) estado.paso = 3;
  guardarEstado(root, estado);
  return { ok: true, estado };
}

// [RETRATOS Y FOTOGRAMAS, 2026-12-01] Las imagenes llegan
// DESPUES del texto (las genera el panel al crear la biblia
// o el storyboard) y se fusionan por nombre/indice sin
// tocar el resto del estado.
function guardarRetratos(root, retratos = {}, referencias = {}) {
  const estado = leerEstado(root);
  for (const p of estado.biblia || []) {
    const ruta = retratos[p.nombre];
    if (typeof ruta === "string" && ruta.trim()) p.retrato = ruta.trim();
  }
  for (const l of estado.locaciones || []) {
    const ruta = referencias[l.nombre];
    if (typeof ruta === "string" && ruta.trim()) l.referencia = ruta.trim();
  }
  guardarEstado(root, estado);
  return { ok: true, estado };
}

function guardarFotogramas(root, fotogramas = {}, referencias = {}, errores = {}) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  clips.forEach((clip, i) => {
    const error = errores[i] ?? errores[String(i)];
    if (typeof error === "string" && error.trim()) clip.fotogramaError = error.trim().slice(0, 300);
    const ruta = fotogramas[i] ?? fotogramas[String(i)];
    if (typeof ruta === "string" && ruta.trim()) {
      delete clip.fotogramaError;
      clip.fotograma = ruta.trim();
      // [FOTOGRAMA CON PROCEDENCIA] Se anota CON QUE foto
      // de la biblia se hizo este fotograma. Si el usuario
      // cambia esa foto en la biblia, el panel compara y
      // marca el fotograma como desactualizado: asi la IA
      // siempre sabe que fotos cambiaron y cuales clips
      // hay que rehacer. Sin anotacion no hay deteccion.
      const ref = referencias[i] ?? referencias[String(i)];
      clip.fotogramaRef = typeof ref === "string" ? ref.trim() : "";
    }
  });
  guardarEstado(root, estado);
  return { ok: true, estado };
}

// [EMPEZAR DE CERO, 2026-12-01] Luis pidio una forma de
// limpiar todo y empezar de cero: borra SOLO el estado de la
// produccion (.editcore/estudio.json) y la copia del guion
// oficial que el panel hizo (guion-oficial.* en la raiz). Los
// archivos del usuario (su guion original, sus documentos)
// NO se tocan jamas.
function reiniciarEstudio(root) {
  const base = path.resolve(root || ".");
  const estado = leerEstado(base);
  const archivoGuion = String(estado?.guion?.archivo || "");
  try { fs.rmSync(rutaEstado(base), { force: true }); } catch { /* sin estado: ya esta en cero */ }
  if (/^guion-oficial\.[a-z0-9]+$/i.test(archivoGuion)) {
    try { fs.rmSync(path.join(base, archivoGuion), { force: true }); } catch { /* sin copia: nada que borrar */ }
  }
  return { ok: true, estado: leerEstado(base) };
}

// [IDENTIDAD DE CINE, 2026-12-02] La identidad <<este
// proyecto es de cine>> NO puede vivir en el estado de la
// produccion: Luis limpio la produccion y el ruteo dejo de
// reconocer a VIOLETA (abrio en el IDE). La identidad es un
// marcador aparte (.editcore/cine.json) que el reinicio NO
// borra: empezar de cero reinicia la produccion, no la
// naturaleza del proyecto.
const ARCHIVO_CINE = path.join(".editcore", "cine.json");

function rutaCine(root) {
  return path.join(path.resolve(root || "."), ARCHIVO_CINE);
}

function marcarProyectoCine(root) {
  const destino = rutaCine(root);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, JSON.stringify({ cine: true, desde: new Date().toISOString() }, null, 2), "utf8");
  return { ok: true };
}

function esProyectoCine(root) {
  const base = path.resolve(root || ".");
  try {
    const marca = JSON.parse(fs.readFileSync(rutaCine(base), "utf8"));
    if (marca && marca.cine === true) return true;
  } catch { /* sin marcador: se mira el estado */ }
  const estado = leerEstado(base);
  return Boolean(estado.guion) || estado.biblia.length > 0 || estado.storyboard.clips.length > 0;
}

// [DIALOGO A NIVEL DE CLIP, 2026-12-07] Las lineas que un
// clip DICE son un dato del clip (clip.dialogo: lista de
// {personaje, linea} o de textos), no de la toma: la toma
// puede tener 8 lineas repartidas entre sus planos y cada
// plano dice solo las suyas. Normaliza a la forma unica
// {personaje, linea} con linea no vacia.
function normalizarDialogoClip(dialogo) {
  if (!Array.isArray(dialogo)) return [];
  const lineas = [];
  for (const d of dialogo) {
    if (typeof d === "string") {
      const l = d.trim();
      if (l) lineas.push({ personaje: "", linea: l });
      continue;
    }
    const linea = String((d && d.linea) || "").trim();
    if (linea) lineas.push({ personaje: String((d && d.personaje) || "").trim(), linea });
  }
  return lineas;
}

function guardarStoryboard(root, clips) {
  const estado = leerEstado(root);
  if (!Array.isArray(clips)) return { ok: false, error: "El storyboard debe ser una lista de clips." };
  estado.storyboard = {
    clips: clips
      .filter((c) => c && (c.prompt || c.toma))
      .map((c, i) => {
        const base = {
          id: String(c.id || `clip-${i + 1}`),
          toma: Number(c.toma) || 0,
          prompt: String(c.prompt || "").trim(),
          descripcion: String(c.descripcion || "").trim(),
          fotograma: String(c.fotograma || "").trim(),
          duracion: [5, 10].includes(Number(c.duracion)) ? Number(c.duracion) : 10,
          modo: c.modo === "IMPLICACION" ? "IMPLICACION" : "DIRECTA",
        };
        // Las lineas asignadas a ESTE clip se conservan
        // tal cual; un clip sin lineas no lleva el campo
        // (la forma historica del storyboard no cambia).
        const dlg = normalizarDialogoClip(c.dialogo);
        if (dlg.length) base.dialogo = dlg;
        // La marca del desglose por momentos tambien se
        // conserva: el plan de un momento presupuesta solo
        // su linea, nunca el dialogo de la toma.
        if (c.desglose === true) base.desglose = true;
        return base;
      }),
    aprobado: false,
    aprobadoEn: null,
  };
  guardarEstado(root, estado);
  return { ok: true, estado };
}

function aprobarStoryboard(root) {
  const estado = leerEstado(root);
  if (!estado.guion) return { ok: false, error: "Sin guion oficial no hay storyboard que aprobar." };
  if (!estado.storyboard.clips.length) return { ok: false, error: "El storyboard esta vacio: primero hay que construirlo." };
  estado.storyboard.aprobado = true;
  estado.storyboard.aprobadoEn = new Date().toISOString();
  if (estado.paso < 4) estado.paso = 4;
  guardarEstado(root, estado);
  return { ok: true, estado };
}

function guardarAjustes(root, ajustes) {
  const estado = leerEstado(root);
  const a = ajustes || {};
  if (["16:9", "9:16", "1:1"].includes(a.formato)) estado.ajustes.formato = a.formato;
  if (["480p", "720p", "1080p"].includes(a.calidad)) estado.ajustes.calidad = a.calidad;
  if ([5, 10].includes(Number(a.duracion))) estado.ajustes.duracion = Number(a.duracion);
  if (typeof a.motor === "string" && a.motor.trim()) estado.ajustes.motor = a.motor.trim();
  if (["real", "animado", "3d", "anime"].includes(a.estilo)) estado.ajustes.estilo = a.estilo;
  if (typeof a.casting === "string" && a.casting.trim()) estado.ajustes.casting = a.casting.trim().slice(0, 300);
  // [CARTA DE LOOK — SKILL CINE-COLOR-LOOK, 2026-12-07]
  // La carta de look de la pelicula (paleta, temperatura,
  // contraste y textura) que cada plan hereda en su campo
  // look. Sin esta rama, guardarAjustes — que escribe los
  // ajustes campo a campo — dejaba la carta fuera y se
  // perdia en silencio (la leccion LV-8 de la casa: toda
  // funcion que filtra campos de la config debe pasar los
  // campos nuevos que los consumidores leen). leerEstado
  // fusiona ajustes por extension (no por lista), asi que
  // una carta ya guardada tampoco se cae al leer.
  if (typeof a.look === "string" && a.look.trim()) estado.ajustes.look = a.look.trim().slice(0, 500);
  // [FASE 3 — COMPUERTA] El modo de autorizacion del
  // proyecto: "ask" (cada paso pagado se aprueba antes) o
  // "auto" (la compuerta registra sola y deja pasar). Es
  // eleccion del usuario, guardada como cualquier ajuste.
  if (["ask", "auto"].includes(a.modoAutorizacion)) estado.ajustes.modoAutorizacion = a.modoAutorizacion;
  // [ALCANCE DE PRODUCCION] La preparacion es de la obra
  // completa, pero la produccion (lo que gasta) se hace
  // por alcance: todo, o un tramo de tomas (una escena, o
  // las tomas que forman un capitulo). El director lo
  // confirma con el usuario y queda guardado aqui; el
  // montaje lo respeta.
  if (a.alcance && typeof a.alcance === "object") {
    const tipo = ["todo", "toma", "capitulo"].includes(a.alcance.tipo) ? a.alcance.tipo : "todo";
    const desde = Math.max(0, Math.floor(Number(a.alcance.desde) || 0));
    const hasta = Math.max(0, Math.floor(Number(a.alcance.hasta) || 0));
    estado.ajustes.alcance = { tipo, desde, hasta };
  }
  guardarEstado(root, estado);
  return { ok: true, estado };
}

function resumen(root) {
  const estado = leerEstado(root);
  // [TABLERO HONESTO, 2026-12-03] Cada clip declara si su
  // fotograma y su video estan EN EL DISCO (la comprobacion
  // que ya hacia verificarActivos, ahora en el estado que
  // pinta el tablero): el tablero dice «listo» solo de lo
  // que existe. La enfermedad que caza: el estado anunciaba
  // «Video listo» de un archivo perdido y el boton
  // Descargar fallaba sin decir por que. Son campos de
  // lectura calculados al momento; guardarStoryboard
  // reconstruye cada clip por su lista de campos y nunca
  // los persiste.
  for (const c of estado.storyboard?.clips || []) {
    c.fotogramaEnDisco = estadoEnDisco(root, c.fotograma);
    c.videoEnDisco = estadoEnDisco(root, c.video);
  }
  const costoPorSegundo = estado.ajustes.calidad === "1080p" ? 0.15 : estado.ajustes.calidad === "480p" ? 0.05 : 0.1;
  const segundos = estado.storyboard.clips.reduce((s, c) => s + (Number(c.duracion) || 0), 0);
  return {
    ok: true,
    estado,
    esCine: esProyectoCine(root),
    grafo: construirGrafo(root, estado),
    costoEstimado: {
      segundos,
      porSegundo: costoPorSegundo,
      total: Math.round(segundos * costoPorSegundo * 100) / 100,
      moneda: "USD",
    },
  };
}

// [CANVAS DEL ESTUDIO — FASE 1, 2026-12-04] La superficie
// que Luis aprobo tras estudiar el proceso de Buzzy: el
// estado de la produccion se dibuja como NODOS conectados
// por hilos (cada clip cuelga de los personajes que salen
// en el, de su locacion y del clip anterior), movibles
// sobre un area de trabajo con zoom. La procedencia se ve;
// no se reconstruye leyendo el chat. El grafo se deriva
// del estado por codigo (la misma regla de nombres que usa
// estudioReferenciasDeClip en el renderer) y las posiciones
// que el usuario acomoda viven en .editcore/canvas.json,
// fuera del estado de produccion: mover un nodo jamas toca
// la biblia ni el storyboard.
const ARCHIVO_CANVAS = path.join(".editcore", "canvas.json");

function rutaCanvas(root) {
  return path.join(path.resolve(root || "."), ARCHIVO_CANVAS);
}

function leerCanvas(root) {
  const vacio = { posiciones: {}, vista: { zoom: 1, panX: 0, panY: 0 } };
  try {
    const datos = JSON.parse(fs.readFileSync(rutaCanvas(root), "utf8"));
    if (!datos || typeof datos !== "object") return vacio;
    const posiciones = {};
    if (datos.posiciones && typeof datos.posiciones === "object") {
      for (const [id, p] of Object.entries(datos.posiciones)) {
        const x = Number(p?.x), y = Number(p?.y);
        if (Number.isFinite(x) && Number.isFinite(y)) posiciones[id] = { x, y };
      }
    }
    const v = datos.vista || {};
    const zoom = Number(v.zoom);
    return {
      posiciones,
      vista: {
        zoom: Number.isFinite(zoom) ? Math.min(2, Math.max(0.1, zoom)) : 1,
        panX: Number.isFinite(Number(v.panX)) ? Number(v.panX) : 0,
        panY: Number.isFinite(Number(v.panY)) ? Number(v.panY) : 0,
      },
    };
  } catch {
    return vacio;
  }
}

function guardarCanvas(root, datos = {}) {
  const limpio = leerCanvas(root);
  if (datos.posiciones && typeof datos.posiciones === "object") {
    limpio.posiciones = {};
    for (const [id, p] of Object.entries(datos.posiciones).slice(0, 500)) {
      const x = Number(p?.x), y = Number(p?.y);
      if (Number.isFinite(x) && Number.isFinite(y)) limpio.posiciones[String(id)] = { x: Math.round(x), y: Math.round(y) };
    }
  }
  if (datos.vista && typeof datos.vista === "object") {
    const zoom = Number(datos.vista.zoom);
    limpio.vista = {
      zoom: Number.isFinite(zoom) ? Math.min(2, Math.max(0.1, zoom)) : limpio.vista.zoom,
      panX: Number.isFinite(Number(datos.vista.panX)) ? Number(datos.vista.panX) : limpio.vista.panX,
      panY: Number.isFinite(Number(datos.vista.panY)) ? Number(datos.vista.panY) : limpio.vista.panY,
    };
  }
  const destino = rutaCanvas(root);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, JSON.stringify(limpio, null, 2), "utf8");
  return { ok: true, canvas: limpio };
}

function construirGrafo(root, estado) {
  const e = estado || {};
  const nodos = [];
  const aristas = [];
  if (e.guion) {
    nodos.push({
      id: "guion",
      tipo: "guion",
      titulo: "Guion",
      sub: String(e.guion.nombreOriginal || e.guion.archivo || ""),
      img: "",
      imgEnDisco: "sin-registrar",
    });
    // [EL CICLO DE LUIS, 2026-12-04] Tras ver el ciclo de
    // Buzzy de inicio a fin, Luis dicto el orden que el
    // canvas debe mostrar: guion -> el fragmento del guion
    // a producir -> personajes -> locaciones -> plan de
    // trabajo aprobado -> el plan de cada escena -> el
    // video de cada escena, descargable. El DESGLOSE es el
    // fragmento: el analisis del guion (tomas y lineas)
    // como documento legible junto al guion.
    const an = e.guion.analisis;
    if (an && (an.totalTomas || an.tomas?.length)) {
      const lineasDesglose = [`${an.totalTomas || an.tomas.length} tomas · ${an.lineas || 0} líneas`];
      for (const t of an.tomas || []) lineasDesglose.push(`Toma ${t.numero} — ${t.encabezado || ""} (${t.lineas || 0} líneas)`);
      nodos.push({
        id: "desglose",
        tipo: "desglose",
        titulo: "Desglose — el fragmento a producir",
        sub: lineasDesglose.join("\n").slice(0, 1800),
        img: "",
        imgEnDisco: "sin-registrar",
      });
      aristas.push({ de: "desglose", a: "guion", tipo: "secuencia" });
    }
  }
  const idPersonaje = (nombre) => `per:${nombre}`;
  const idLocacion = (nombre) => `loc:${nombre}`;
  for (const p of e.biblia || []) {
    if (!p?.nombre) continue;
    const img = String(p.retrato || p.hoja || "");
    nodos.push({
      id: idPersonaje(p.nombre),
      tipo: "personaje",
      titulo: String(p.nombre),
      sub: String(p.descripcion || "").slice(0, 140),
      img,
      imgEnDisco: estadoEnDisco(root, img),
    });
  }
  for (const l of e.locaciones || []) {
    if (!l?.nombre) continue;
    const img = String(l.referencia || "");
    nodos.push({
      id: idLocacion(l.nombre),
      tipo: "locacion",
      titulo: String(l.nombre),
      sub: "",
      img,
      imgEnDisco: estadoEnDisco(root, img),
    });
  }
  const clips = e.storyboard?.clips || [];
  if (clips.length) {
    // El PLAN DE TRABAJO APROBADO es un paso propio del
    // ciclo: sin storyboard aprobado no hay produccion, y
    // ese estado se VE como nodo antes de las cadenas.
    nodos.push({
      id: "aprobacion",
      tipo: "aprobacion",
      titulo: "Plan de trabajo",
      sub: e.storyboard.aprobado
        ? `Storyboard aprobado — ${clips.length} clips listos para producir`
        : "Storyboard pendiente de aprobación — sin aprobar no se produce",
      aprobado: Boolean(e.storyboard.aprobado),
      img: "",
      imgEnDisco: "sin-registrar",
    });
    aristas.push({ de: "aprobacion", a: nodos.some((n) => n.id === "desglose") ? "desglose" : "guion", tipo: "secuencia" });
  }
  const conteoPorToma = {};
  let idPlanAnterior = null;
  clips.forEach((c, i) => {
    const toma = c.toma || 1;
    conteoPorToma[toma] = (conteoPorToma[toma] || 0) + 1;
    const orden = conteoPorToma[toma];
    const codigo = `T${String(toma).padStart(2, "0")}-C${String(orden).padStart(2, "0")}`;
    // [IDENTIDAD ESTABLE, 2026-12-07] La cadena se keya
    // por el id estable del clip — el mismo que persiste
    // guardarStoryboard y con el que nacen los momentos
    // del desglose (clip-t<n>-m<k>) — nunca por su lugar
    // en la lista: con indices, reemplazar los clips de
    // una toma corria las posiciones guardadas de todas
    // las demas cadenas y el desglose no se veia en el
    // area de trabajo (Luis solo vio «se elimino la
    // foto»). Las claves viejas por indice en canvas.json
    // simplemente dejan de casar; no se migra nada.
    const idClip = String(c.id || `clip-${i + 1}`);
    const idPlan = `plan:${idClip}`;
    const idFoto = `foto:${idClip}`;
    const idVideo = `video:${idClip}`;
    // [CADENA POR CLIP, 2026-12-04] Luis comparo las fotos
    // de CineditCore y de Buzzy y pidio corregir "el enlace
    // entre plan, descripcion y acciones ya creadas": el
    // clip no es una tarjeta unica con todo apretado — es
    // una CADENA de nodos enlazados, como en Buzzy: el PLAN
    // (documento legible con la descripcion y el prompt)
    // cuelga de sus personajes y su locacion, y de el nacen
    // el FOTOGRAMA y el VIDEO ya creados, cada uno en su
    // nodo con su verdad de disco.
    nodos.push({
      id: idPlan,
      tipo: "plan",
      titulo: codigo,
      toma,
      orden,
      sub: String(c.descripcion || "").slice(0, 600),
      prompt: String(c.prompt || "").slice(0, 600),
      img: "",
      imgEnDisco: "sin-registrar",
      duracion: Number(c.duracion) || 0,
      modo: c.modo === "IMPLICACION" ? "IMPLICACION" : "DIRECTA",
      plan: c.plan ? { dialogo: (c.plan.dialogo || []).length, duracionSugerida: Number(c.plan.duracionSugerida) || 0, pendientes: (c.plan.pendientes || []).length } : null,
    });
    nodos.push({
      id: idFoto,
      tipo: "foto",
      titulo: `${codigo} · Fotograma`,
      toma,
      orden,
      sub: "",
      img: String(c.fotograma || ""),
      imgEnDisco: estadoEnDisco(root, c.fotograma),
      verificacion: c.verificacion ? { cumple: Boolean(c.verificacion.cumple) } : null,
      ejecucion: c.ejecucion?.paso === "fotograma" ? "fotograma" : null,
    });
    nodos.push({
      id: idVideo,
      tipo: "video",
      titulo: `${codigo} · Video`,
      toma,
      orden,
      sub: "",
      img: "",
      imgEnDisco: "sin-registrar",
      video: String(c.video || ""),
      videoEnDisco: estadoEnDisco(root, c.video),
      ejecucion: c.ejecucion?.paso === "video" ? "video" : null,
      fase: c.ejecucion?.paso === "video" ? String(c.ejecucion.fase || "") : "",
    });
    const texto = `${c.prompt || ""}\n${c.descripcion || ""}`;
    for (const p of e.biblia || []) {
      if (p?.nombre && (p.hoja || p.retrato) && texto.includes(p.nombre)) {
        aristas.push({ de: idPlan, a: idPersonaje(p.nombre), tipo: "personaje" });
      }
    }
    const loc = [...(e.locaciones || [])]
      .filter((x) => x?.nombre && x?.referencia && texto.includes(x.nombre))
      .sort((a, b) => texto.indexOf(a.nombre) - texto.indexOf(b.nombre))[0];
    if (loc) aristas.push({ de: idPlan, a: idLocacion(loc.nombre), tipo: "locacion" });
    aristas.push({ de: idFoto, a: idPlan, tipo: "produce" });
    aristas.push({ de: idVideo, a: idFoto, tipo: "produce" });
    if (idPlanAnterior) aristas.push({ de: idPlan, a: idPlanAnterior, tipo: "secuencia" });
    else aristas.push({ de: idPlan, a: "aprobacion", tipo: "secuencia" });
    idPlanAnterior = idPlan;
  });
  layoutCanvas(nodos);
  return { nodos, aristas };
}

// [RENGLONES POR TOMA, 2026-12-07] La produccion se lee
// como renglones de texto: cada TOMA es una fila — sus
// momentos fluyen a la DERECHA dentro de su fila y al
// terminar la toma, la siguiente baja a la fila de abajo.
// Las referencias viven en su zona al inicio — guion y su
// desglose arriba, personajes en la fila siguiente,
// locaciones y el plan de trabajo aprobado despues — sin
// pisar las cadenas. Dentro de la fila de su toma, cada
// momento ocupa su COLUMNA y su cadena se apila en
// vertical: plan arriba, fotograma en medio, video abajo.
// Historia de la geometria: la primera apilaba los
// momentos hacia abajo (una torre ilegible con 252
// momentos) y la segunda los puso en una sola banda
// horizontal infinita; Luis juzgo las dos en vivo y dicto
// esta: por tomas, escalonadas, como renglones. Es solo
// la posicion de nacimiento: el usuario reacomoda y su
// acomodo manda (canvas.json). El renderer aplica el
// mismo acomodo a todo nodo sin posicion guardada
// (estudioAcomodoCanvas): una sola geometria, celda a
// celda.
function layoutCanvas(nodos) {
  const PASO_X = 286;
  // La fila de cada toma: su y de arranque y la columna
  // de cada momento. El paso de columna (400) deja sitio
  // al nodo mas ancho, el plan (340); las y de la columna
  // salen de los altos de nodo del renderer (plan 300,
  // fotograma 216, video 216) con 28 de respiro entre
  // eslabones: el fotograma va a +328 y el video a +572.
  // El paso de fila es el alto de una cadena completa —
  // 572 hasta el video, mas sus 216 de alto, mas el
  // respiro de 28 —: la fila siguiente nunca pisa la
  // cadena de la anterior.
  const Y_RIO = 940;
  const PASO_COL = 400;
  const DESPLAZA_FOTO = 328;
  const DESPLAZA_VIDEO = 572;
  const PASO_FILA = DESPLAZA_VIDEO + 216 + 28;
  let per = 0, loc = 0;
  const totalLoc = nodos.filter((n) => n.tipo === "locacion").length;
  const claves = [];
  const vistas = new Set();
  for (const n of nodos) {
    if (n.tipo !== "plan" && n.tipo !== "foto" && n.tipo !== "video") continue;
    const clave = `${Number(n.toma) || 0}:${Number(n.orden) || 0}`;
    if (!vistas.has(clave)) { vistas.add(clave); claves.push(clave); }
  }
  claves.sort((a, b) => {
    const pa = a.split(":"), pb = b.split(":");
    return (Number(pa[0]) - Number(pb[0])) || (Number(pa[1]) - Number(pb[1]));
  });
  // Las claves ya vienen en orden (toma, momento): se
  // agrupan por toma y cada toma recibe su fila — dentro
  // de la fila, la columna del momento es su lugar en la
  // toma, no su lugar en el guion entero.
  const celdaDe = new Map();
  const porToma = new Map();
  for (const clave of claves) {
    const toma = Number(clave.split(":")[0]);
    if (!porToma.has(toma)) porToma.set(toma, []);
    porToma.get(toma).push(clave);
  }
  [...porToma.keys()].forEach((toma, fila) => {
    porToma.get(toma).forEach((clave, j) => {
      celdaDe.set(clave, { x: 24 + j * PASO_COL, y: Y_RIO + fila * PASO_FILA });
    });
  });
  for (const n of nodos) {
    if (n.tipo === "guion") { n.x = 24; n.y = 24; }
    else if (n.tipo === "desglose") { n.x = 300; n.y = 24; }
    else if (n.tipo === "personaje") { n.x = 24 + per * PASO_X; n.y = 400; per += 1; }
    else if (n.tipo === "locacion") { n.x = 24 + loc * PASO_X; n.y = 660; loc += 1; }
    else if (n.tipo === "aprobacion") { n.x = 24 + Math.max(1, totalLoc) * PASO_X; n.y = 660; }
    else if (n.tipo === "plan" || n.tipo === "foto" || n.tipo === "video") {
      const base = celdaDe.get(`${Number(n.toma) || 0}:${Number(n.orden) || 0}`) || { x: 24, y: Y_RIO };
      n.x = base.x;
      n.y = n.tipo === "plan" ? base.y : n.tipo === "foto" ? base.y + DESPLAZA_FOTO : base.y + DESPLAZA_VIDEO;
    }
  }
  return nodos;
}

function limpiarVerificacion(root, indice) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  const clip = clips[Number(indice)];
  if (!clip) return { ok: false, error: `No existe el clip ${indice} (hay ${clips.length}).` };
  // Un fotograma nuevo (o con pase de identidad) nace SIN
  // verificar: el registro anterior era de OTRA imagen.
  delete clip.verificacion;
  guardarEstado(root, estado);
  return { ok: true, estado };
}

function guardarVerificacion(root, indice, verificacion = {}) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  const clip = clips[Number(indice)];
  if (!clip) return { ok: false, error: `No existe el clip ${indice} (hay ${clips.length}).` };
  clip.verificacion = {
    cumple: Boolean(verificacion.cumple),
    notas: String(verificacion.notas || "").slice(0, 400),
    en: new Date().toISOString(),
  };
  guardarEstado(root, estado);
  return { ok: true, estado };
}

// [FASE 2 — EL PLAN COMO ARTEFACTO, 2026-12-04] El metodo
// aprendido de Buzzy: nada se genera sin su plan, y el plan
// es un DOCUMENTO con campos, no una frase del chat. Este
// generador lo deriva del storyboard y del guion oficial en
// codigo determinista: accion, encuadre, referencias con su
// verdad de disco, dialogo VERBATIM extraido del fragmento
// de la toma, sonido, duracion sugerida con su razon (que
// el dialogo quepa completo) y la lista de revision
// posterior. Lo que el guion no especifica se DECLARA en
// noEspecificado, jamas se inventa; los pendientes de la
// revision del plano anterior viajan escritos a este plan
// como estado, no como hecho.
function fragmentoDeToma(root, numeroToma) {
  try {
    const g = leerGuion(root);
    if (!g.ok || !g.texto) return [];
    const bloques = new Map();
    let actual = null;
    for (const linea of String(g.texto).split(/\r?\n/)) {
      const mToma = linea.match(/^\s*Toma\s+(\d+)\s*[.:\-]?\s*(.*)$/i);
      if (mToma) {
        actual = Number(mToma[1]);
        if (!bloques.has(actual)) bloques.set(actual, []);
        continue;
      }
      if (actual !== null) bloques.get(actual).push(linea);
    }
    return bloques.get(Number(numeroToma)) || [];
  } catch { return []; }
}

function extraerDialogo(lineasFragmento, nombres) {
  const claves = new Map();
  for (const n of nombres || []) {
    const limpio = String(n || "").trim();
    if (limpio) claves.set(limpio.toUpperCase(), limpio);
  }
  const dialogo = [];
  const lineas = Array.isArray(lineasFragmento) ? lineasFragmento : [];
  for (let k = 0; k < lineas.length; k++) {
    const cruda = String(lineas[k] || "");
    const linea = cruda.trim();
    if (!linea) continue;
    const mA = linea.match(/^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .']{1,38})[:：]\s*(.+)$/);
    if (mA && claves.has(mA[1].trim().toUpperCase())) {
      dialogo.push({ personaje: claves.get(mA[1].trim().toUpperCase()), linea: mA[2].trim() });
      continue;
    }
    if (claves.has(linea.toUpperCase())) {
      for (let j = k + 1; j < lineas.length; j++) {
        const sig = String(lineas[j] || "").trim();
        if (!sig) continue;
        if (!claves.has(sig.toUpperCase()) && !/^\s*Toma\s+\d+/i.test(sig)) {
          dialogo.push({ personaje: claves.get(linea.toUpperCase()), linea: sig });
          k = j;
        }
        break;
      }
    }
  }
  return dialogo;
}

// [DESGLOSE POR MOMENTOS — REGLA DE LUIS, 2026-12-07]
// El director desglosa cada toma EN AUTOMATICO por
// momentos: un momento = un clip = una accion o UN turno
// de dialogo, con SOLO la linea de ese momento verbatim.
// El ejemplo de Luis (la escena 1 en 11 momentos) es la
// plantilla de toda la pelicula: el parrafo de accion
// inicial es UN clip sin dialogo (aunque traiga varias
// acciones encadenadas con «;»), cada turno de dialogo es
// un clip con su sola linea, y TODO bloque narrativo — el
// inicial, los de ENTRE turnos y el posterior al ultimo
// dialogo — es su propio clip SIN dialogo, en orden (en
// la Toma 1, los momentos 8 y 10 del ejemplo son esos
// clips silenciosos). La narrativa jamas se pega como
// acotacion al clip que sigue ni se convierte en dialogo.
// Solo los fragmentos parenteticos pegados a una linea
// (dentro de ella, o en las lineas que empiezan con «(»
// inmediatamente despues, la regla de cierre de turno)
// viajan dentro del clip de esa linea. Determinista: no inventa texto, solo
// corta el fragmento por su forma de guion (nombre del
// hablante en su linea, como extraerDialogo patron B, o
// «NOMBRE: linea», patron A). Los nombres se normalizan
// a la forma de la biblia/declarados cuando el fragmento
// los nombra («JAVIER» -> «Javier»); NO se inventan
// versiones: si el texto dice «Javier» a secas, el clip
// dice «Javier» — la version exacta la resuelve la
// disciplina de entradas al generar, con su negativa.
function desglosarFragmento(lineasFragmento, opciones = {}) {
  const claves = new Map();
  for (const n of Array.isArray(opciones.nombres) ? opciones.nombres : []) {
    const limpio = String(n || "").trim();
    // La primera forma declarada manda (la biblia va
    // primero en la lista del llamador): «JOSUÉ JR.» se
    // normaliza a la forma de la biblia, no a otra lista.
    if (limpio && !claves.has(limpio.toUpperCase())) claves.set(limpio.toUpperCase(), limpio);
  }
  const FORMA_NOMBRE = /^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .']{1,38}$/;
  // Devuelve el nombre del hablante si la linea ES un
  // encabezado de turno; con claves declaradas exige
  // pertenencia (la conservaduria de extraerDialogo); sin
  // claves, acepta la forma en mayusculas y la normaliza
  // a forma de nombre propio.
  const nombreDeTurno = (texto) => {
    const t = String(texto || "").trim();
    if (!t) return null;
    if (claves.has(t.toUpperCase())) return claves.get(t.toUpperCase());
    if (!claves.size && FORMA_NOMBRE.test(t)) {
      return t.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
    }
    return null;
  };
  const lineas = (Array.isArray(lineasFragmento) ? lineasFragmento : []).map((l) => String(l || ""));
  const momentos = [];
  let narrativa = [];
  const textoNarrativa = () => narrativa.join(" ").replace(/\s+/g, " ").trim();
  const volcarNarrativaComoClip = () => {
    const textoN = textoNarrativa();
    narrativa = [];
    if (textoN) momentos.push({ descripcion: textoN, prompt: textoN, dialogo: [] });
  };
  const momentoDialogo = (personaje, lineaTexto) => {
    const descripcion = `${personaje} dice: «${lineaTexto}»`.trim();
    return { descripcion, prompt: descripcion, dialogo: [{ personaje, linea: lineaTexto }] };
  };
  const registrarTurno = (personaje, lineaTexto) => {
    // Todo bloque narrativo acumulado (el parrafo previo
    // al primer dialogo y los bloques ENTRE turnos) nace
    // como su propio momento SIN dialogo antes del turno:
    // en el ejemplo de Luis esos bloques se numeran como
    // momentos (el 8 y el 10 de la Toma 1), no como
    // acotacion del clip que sigue.
    volcarNarrativaComoClip();
    momentos.push(momentoDialogo(personaje, lineaTexto));
  };
  let i = 0;
  while (i < lineas.length) {
    const linea = String(lineas[i] || "").trim();
    if (!linea) { i += 1; continue; }
    // Patron A: «NOMBRE: linea» en la misma linea (solo
    // con el nombre declarado, como extraerDialogo).
    const mA = linea.match(/^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .']{1,38})[:：]\s*(.+)$/);
    if (mA && claves.has(mA[1].trim().toUpperCase())) {
      registrarTurno(claves.get(mA[1].trim().toUpperCase()), mA[2].trim());
      i += 1;
      continue;
    }
    // Patron B: el nombre solo en su linea; su turno es
    // la linea inmediata siguiente, mas las acotaciones
    // entre parentesis pegadas a ella (la forma del
    // guion: «(le da un beso a Doña Ofelia...)» cierra el
    // turno de Don Josue en la Toma 2). Una linea
    // narrativa tras el dialogo NUNCA se traga como
    // dialogo: es un momento silencioso propio, en orden
    // (el ejemplo de Luis numera esos bloques como
    // momentos: el «Se escuchan voces inaudibles...» es
    // el momento 8 de la Toma 1, no acotacion de nadie).
    const personaje = nombreDeTurno(linea);
    if (personaje) {
      const primera = i + 1 < lineas.length ? String(lineas[i + 1] || "").trim() : "";
      if (primera && !nombreDeTurno(primera) && !/^Toma\s+\d+/i.test(primera)) {
        const partes = [primera];
        let j = i + 2;
        while (j < lineas.length) {
          const sig = String(lineas[j] || "").trim();
          if (!sig.startsWith("(")) break;
          partes.push(sig);
          j += 1;
        }
        registrarTurno(personaje, partes.join(" "));
        i = j;
        continue;
      }
      // Nombre sin linea que lo siga: es narrativa, no un
      // turno (una mencion dentro del texto de la toma).
    }
    narrativa.push(linea);
    i += 1;
  }
  volcarNarrativaComoClip();
  return momentos;
}

// Lee el fragmento de la toma del guion oficial y lo
// desglosa por momentos. Los nombres validos salen de la
// biblia y de los personajes declarados en el guion.
function desglosarToma(root, numeroToma) {
  const estado = leerEstado(root);
  const fragmento = fragmentoDeToma(root, numeroToma);
  if (!fragmento.length) {
    return { ok: false, error: `La toma ${numeroToma} no tiene fragmento en el guion oficial (o el proyecto aun no tiene guion cargado).` };
  }
  // La biblia va primero: en colisiones manda su forma
  // (desglosarFragmento conserva la primera por clave).
  const nombres = [];
  for (const p of estado.biblia || []) if (p?.nombre) nombres.push(p.nombre);
  for (const n of estado.guion?.analisis?.personajesDeclarados || []) nombres.push(n);
  const momentos = desglosarFragmento(fragmento, { nombres });
  if (!momentos.length) return { ok: false, error: `La toma ${numeroToma} no produjo ningun momento.` };
  return { ok: true, numeroToma: Number(numeroToma), momentos };
}

// Persiste los momentos de UNA toma en el storyboard:
// reemplazo quirurgico — los clips de las demas tomas
// quedan intactos (con su plan, su video y su
// fotograma); los de esta toma se sustituyen en el lugar
// del primero de ellos (o en orden de toma si la toma no
// tenia clips). Los momentos nacen con duracion 10 (la
// util del modelo: el minimo del H3, regla de Luis) y la
// marca desglose. El storyboard vuelve a quedar SIN
// aprobar: cambio el contenido, se juzga de nuevo.
function guardarDesgloseToma(root, numeroToma, momentos) {
  const estado = leerEstado(root);
  const n = Number(numeroToma);
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: "Numero de toma no valido." };
  if (!Array.isArray(momentos) || !momentos.length) return { ok: false, error: "El desglose no trajo momentos." };
  const previos = estado.storyboard?.clips || [];
  const nuevos = momentos.map((m, k) => {
    const base = {
      id: `clip-t${n}-m${k + 1}`,
      toma: n,
      prompt: String(m.prompt || m.descripcion || "").trim(),
      descripcion: String(m.descripcion || "").trim(),
      fotograma: "",
      duracion: 10,
      modo: "DIRECTA",
      desglose: true,
    };
    const dlg = normalizarDialogoClip(m.dialogo);
    if (dlg.length) base.dialogo = dlg;
    return base;
  });
  const salida = [];
  let insertados = false;
  let reemplazados = 0;
  for (const c of previos) {
    if (Number(c.toma || 1) === n) {
      reemplazados += 1;
      if (!insertados) { salida.push(...nuevos); insertados = true; }
      continue;
    }
    salida.push(c);
  }
  if (!insertados) {
    const pos = salida.findIndex((c) => Number(c.toma || 1) > n);
    if (pos === -1) salida.push(...nuevos);
    else salida.splice(pos, 0, ...nuevos);
  }
  estado.storyboard = { ...(estado.storyboard || {}), clips: salida, aprobado: false, aprobadoEn: null };
  guardarEstado(root, estado);
  return { ok: true, momentos: nuevos.length, reemplazados, estado };
}

// [INTENCION DEL MOMENTO, 2026-12-07] La acotacion
// escenica del momento («en tono de burla», «enojado»,
// «en tono de mitote e intriga») dirige la interpretacion
// de la voz. Se busca la frase de tono en el texto, sin
// inventar otra: si el texto no declara tono, no se le
// pone ninguno. Vive AQUI, junto al plan que la consume;
// intencionDelMomento (estudio-tools) delega en esta
// funcion — una sola copia del extractor, sin gemelos.
// [LIMPIEZA DE LA INTENCION, 2026-12-07] La actitud
// puede vivir en un parentetico DENTRO de la linea
// («...a las muñecas (Josué jr. se burla riéndose)?»):
// las clases de cola de los patrones se detienen ante
// parentesis, comillas angulares y signos de cierre, y
// toda captura pasa por limpiarIntencion, que recorta
// puntuacion/comillas/parentesis colgando en los
// extremos. Sin esta doble guarda el extractor devolvia
// «riéndose)?»» — basura que el momento siguiente
// heredaba tal cual (cazado en vivo en la Toma 1).
// «se burla» abre la lista de actitudes para que la
// frase se lea completa («se burla riéndose») y no
// desde su ultima palabra. Conservador como siempre:
// «(llega Josué)» no es actitud y no produce intencion.
function limpiarIntencion(s) {
  return String(s || "")
    .replace(/^[\s.,;:!?¿?»«"“”'()\[\]—-]+/, "")
    .replace(/[\s.,;:!?¿?»«"“”'()\[\]—-]+$/, "")
    .trim();
}

function extraerIntencion(texto) {
  const t = String(texto || "");
  const mTono = t.match(/en tono de [^.,;:()«»?!¿¡\n]+|tono de [^.,;:()«»?!¿¡\n]+/i);
  if (mTono) return limpiarIntencion(mTono[0]);
  const mActitud = t.match(/\b(se burla|enojad[oa]|furios[oa]|gritando|en voz baja|llorando|riéndose|riendo|burlándose|con burla|nervios[oa]|asustad[oa]|triste|alegre|preocupad[oa])\b[^.,;:()«»?!¿¡\n]*/i);
  return mActitud ? limpiarIntencion(mActitud[0]) : "";
}

// [ACTUACION — SKILL CINE-ACTUACION, 2026-12-07] El
// gesto clave del momento: la accion corporal ESCRITA
// que cuenta el momento (la gramática oficial del
// fabricante escribe la accion por parte del cuerpo).
// Patrones declarados y conservadores, en orden: gana el
// primero que casa con el texto PROPIO del momento
// (acotaciones entre parentesis incluidas, que viajan en
// la linea y en la descripcion). Lo que el texto no
// escribe no se deriva: sin gesto escrito, el campo
// queda vacio y la actuacion se dirige solo con la
// accion del plan. Una sola copia del extractor, aqui,
// junto al plan que lo consume.
const PATRONES_GESTO = [
  /su sonrisa se apaga[^.;()]*/i,
  /frunce el ceño[^.;()]*/i,
  /se acomoda la camisa[^.;()]*/i,
  /limpi[aá]ndose[^.;()]*/i,
  /l[aá]grimas le ruedan[^.;()]*/i,
  /lo toma del brazo[^.;()]*/i,
  /lo jalonea[^.;()]*/i,
  /se abrazan[^.;()]*/i,
  /abrazando[^.;()]*/i,
  /abraza[^.;()]*/i,
  /mira (?:a|hacia|con) [^.;()]*/i,
  /lo sigue con la mirada[^.;()]*/i,
  /la sigue con la mirada[^.;()]*/i,
  /se levanta[^.;()]*/i,
  /se acerca[^.;()]*/i,
  /se aproxima[^.;()]*/i,
  /se sienta[^.;()]*/i,
];

function extraerGestoClave(texto) {
  const t = String(texto || "");
  for (const p of PATRONES_GESTO) {
    const m = t.match(p);
    if (m) return limpiarIntencion(m[0]);
  }
  return "";
}

// [REGISTRO — SKILL CINE-ACTUACION, 2026-12-07] El
// registro emocional de la interpretacion: primero la
// palabra de emocion o estado ESCRITA en el momento
// («desesperado», «se enfada», «está ido»); si el texto
// no trae ninguna, se traduce la intencion ya extraida
// con una tabla declarada (cada etiqueta nace de una
// palabra escrita en la intencion: burla, voz baja,
// mitote...). Sin palabra escrita ni intencion, el
// registro queda vacio: no se le pone emocion a un
// momento que el guion deja neutro.
const MAPA_REGISTRO_INTENCION = [
  [/burla/i, "de burla"],
  [/voz baja/i, "contenido, en voz baja"],
  [/mitote|intriga/i, "de intriga"],
  [/gritando|a gritos/i, "a gritos"],
  [/llorando/i, "en llanto"],
  [/enojad/i, "de enojo"],
  [/riéndose|riendo/i, "risueño"],
  [/nervios/i, "nervioso"],
  [/asustad/i, "con temor"],
  [/triste/i, "triste"],
  [/preocupad/i, "preocupado"],
];

function extraerRegistro(texto, intencion) {
  const t = String(texto || "");
  const mEmocion = t.match(/\b(desesperad[oa]|enojad[oa]|furios[oa]|nervios[oa]|asustad[oa]|avergonzad[oa]|atormentad[oa]|preocupad[oa]|triste|contenid[oa]|callad[oa])\b[^.,;:()«»?!¿¡\n]*/i);
  if (mEmocion) return limpiarIntencion(mEmocion[0]);
  const mEstado = t.match(/\b(se enfada|est[áa] ido)\b/i);
  if (mEstado) return limpiarIntencion(mEstado[0]);
  const inten = String(intencion || "");
  if (inten) {
    for (const [patron, etiqueta] of MAPA_REGISTRO_INTENCION) {
      if (patron.test(inten)) return etiqueta;
    }
  }
  return "";
}

// [TRATAMIENTO — SKILL CINE-ESCENAS-SENSIBLES,
// 2026-12-07] Como se filma la situacion sensible de un
// momento: directo, sugerido (por implicacion) o elidido
// (el acto no aparece en ninguna imagen). Se deriva SOLO
// de marcas ESCRITAS en el texto propio del momento —
// las del guion corregido de Violeta son el patron real:
// «[Dirección corregida — implicación: la cámara se
// queda en el rostro... La cámara no entra]» (Toma 4) y
// «Flashback [dirección corregida]: ... sin mostrar
// ningún acto» (Toma 5) — o del modo IMPLICACION que el
// storyboard ya declare para el clip. El testimonio
// NARRADO en dialogo (la Toma 5 cuenta el abuso en la
// plazuela) no trae marca de direccion: queda directo,
// porque contar no es mostrar. Sin marca, «directo»:
// ningun momento se vuelve sensible por sospecha.
// ELIDIDO manda sobre SUGERIDO (es el tratamiento mas
// restrictivo: si el texto declara que ninguna imagen
// muestra el acto y que el tiempo pasa sobre un fundido,
// eso gobierna el momento entero).
const PATRONES_TRATAMIENTO_ELIDIDO = [
  /en ninguna imagen se muestra/i,
  /fundido[^.;\n]*a negro/i,
  /paso de los años/i,
  /se elide/i,
  /\belipsis\b/i,
  /corte a negro/i,
];
const PATRONES_TRATAMIENTO_SUGERIDO = [
  /direcci[óo]n corregida/i,
  /implicaci[óo]n/i,
  /la c[áa]mara no entra/i,
  /la c[áa]mara se queda/i,
  /sin mostrar/i,
  /no se muestra/i,
  /se sugiere/i,
  /fuera de campo/i,
  /nunca se muestra/i,
  /jam[áa]s se muestra/i,
];

function extraerTratamiento(texto, clip) {
  const t = String(texto || "");
  for (const p of PATRONES_TRATAMIENTO_ELIDIDO) {
    const m = t.match(p);
    if (m) {
      return {
        tratamiento: "elidido",
        razon: `Derivado de la marca escrita del guion («${m[0]}»): el acto queda elidido — ninguna imagen lo muestra; se filma el antes y el despues, y el corte con el paso del tiempo carga lo que paso (skill de escenas sensibles).`,
      };
    }
  }
  for (const p of PATRONES_TRATAMIENTO_SUGERIDO) {
    const m = t.match(p);
    if (m) {
      return {
        tratamiento: "sugerido",
        razon: `Derivado de la marca escrita del guion («${m[0]}»): la situacion se filma por implicacion — el rostro, la puerta, el objeto y el sonido la sugieren; el acto no se muestra (skill de escenas sensibles).`,
      };
    }
  }
  if (clip && clip.modo === "IMPLICACION") {
    return {
      tratamiento: "sugerido",
      razon: "El storyboard declara el modo IMPLICACION para este clip: la situacion se trata por implicacion, sugerida y nunca mostrada (skill de escenas sensibles).",
    };
  }
  return {
    tratamiento: "directo",
    razon: "Sin marca escrita de implicacion en el texto del momento ni modo IMPLICACION en el storyboard: el momento se filma directo.",
  };
}

// [CARTA DE LOOK — SKILL CINE-COLOR-LOOK, 2026-12-07]
// La carta neutra por defecto cuando el proyecto no
// declara la suya en ajustes.look: se declara COMO
// default en cada plan (lookOrigen y noEspecificado),
// jamas presentada como eleccion del director ni del
// usuario.
const LOOK_NEUTRO = "luz natural, paleta sobria y contenida, contraste suave, textura fotorrealista";

function lookDelProyecto(estado) {
  const crudo = estado?.ajustes?.look;
  if (typeof crudo === "string" && crudo.trim()) return crudo.trim();
  if (crudo && typeof crudo === "object") {
    const partes = ["paleta", "temperatura", "contraste", "textura"]
      .map((k) => (typeof crudo[k] === "string" && crudo[k].trim() ? `${k}: ${crudo[k].trim()}` : ""))
      .filter(Boolean);
    if (partes.length) return partes.join("; ");
  }
  return "";
}

// El encabezado de la toma en el guion oficial («Toma 1.
// – EXT. Calle casa Javier. Tarde-noche.»): la locacion y
// la hora que la nota de sonido del plan deriva viven ahi,
// no en el fragmento (fragmentoDeToma lo descarta).
function encabezadoDeToma(root, numeroToma) {
  try {
    const g = leerGuion(root);
    if (!g.ok || !g.texto) return "";
    for (const linea of String(g.texto).split(/\r?\n/)) {
      const mToma = linea.match(/^\s*Toma\s+(\d+)\s*[.:\-]?\s*(.*)$/i);
      if (mToma && Number(mToma[1]) === Number(numeroToma)) return linea.trim();
    }
    return "";
  } catch { return ""; }
}

function construirPlanClip(root, estado, i) {
  const clips = estado?.storyboard?.clips || [];
  const c = clips[Number(i)];
  if (!c) return null;
  const conteoPorToma = {};
  let codigo = "";
  clips.forEach((cc, j) => {
    const t = cc.toma || 1;
    conteoPorToma[t] = (conteoPorToma[t] || 0) + 1;
    if (j === Number(i)) codigo = `T${String(t).padStart(2, "0")}-C${String(conteoPorToma[t]).padStart(2, "0")}`;
  });
  const texto = `${c.prompt || ""}\n${c.descripcion || ""}`;
  const noEspecificado = [];
  const personajes = [];
  for (const p of estado.biblia || []) {
    if (p?.nombre && texto.includes(p.nombre)) {
      const ref = p.retrato || p.hoja || "";
      personajes.push({ nombre: p.nombre, referencia: ref, enDisco: estadoEnDisco(root, ref) });
    }
  }
  const loc = [...(estado.locaciones || [])]
    .filter((x) => x?.nombre && x?.referencia && texto.includes(x.nombre))
    .sort((a, b) => texto.indexOf(a.nombre) - texto.indexOf(b.nombre))[0] || null;
  const anterior = Number(i) > 0 ? clips[Number(i) - 1] : null;
  const fragmento = fragmentoDeToma(root, c.toma || 1);
  const dialogo = extraerDialogo(fragmento, (estado.biblia || []).map((p) => p?.nombre));
  if (!dialogo.length) noEspecificado.push("dialogo: no se identificaron lineas verbatim en el fragmento de la toma");
  // [DIALOGO A NIVEL DE CLIP, 2026-12-07] dialogoClip son
  // SOLO las lineas asignadas a ESTE clip en el storyboard
  // (clip.dialogo); nace vacio y JAMAS se rellena con el
  // dialogo de la toma. El primer clip H3 en vivo heredo
  // las lineas de la toma en un plano de juego sin dialogo
  // (y de otra escena) y las voces salieron apretadas. El
  // dialogo de la toma (plan.dialogo) se conserva para
  // cotizar y para el tablero; el motor de referencias
  // solo dice dialogoClip.
  const dialogoClip = normalizarDialogoClip(c.dialogo);
  if (!dialogoClip.length) {
    noEspecificado.push(c.desglose === true
      ? "dialogoClip: momento sin linea por desglose — la toma se leyo entera y este momento no trae dialogo"
      : "dialogoClip: este clip no tiene lineas asignadas a nivel de clip; el dialogo de la toma no se hereda");
  }
  // [INTEGRACION DE ESPECIALISTAS, 2026-12-07] Mandato de
  // Luis: ya no es un solo director — las capas (escena,
  // sonido, actuacion) se CRUZAN en el plan de cada clip
  // antes de generar, no trabajan en silos. Cuatro campos
  // nacen aqui, deterministas y declarados:
  //  - intencion: la del propio momento; si el momento no
  //    declara tono, se HEREDA la del momento
  //    inmediatamente anterior de la misma toma cuando su
  //    texto declara el tono de esta accion (la correccion
  //    del desglose dejo las acotaciones entre turnos como
  //    momentos silenciosos propios: sin este cruce, el
  //    «en tono de burla» nunca llegaba al clip de dialogo
  //    que seguia). Si ningun momento la declara, queda
  //    vacia: no se inventa.
  //  - reaccion: la reaccion ESCRITA de otro personaje
  //    (patrones conservadores, abajo); si no esta escrita,
  //    vacia.
  //  - encuadre (solo momentos de desglose): sugerido por
  //    la gramatica de la skill cine-direccion-escena
  //    segun el tipo de momento; el texto del guion manda
  //    si lo nombra, y el director puede sobreescribir la
  //    sugerencia en el plan — el campo conserva el final.
  //  - sonido (solo momentos de desglose): la nota de 3
  //    datos de la skill cine-sonido (ambiente de la
  //    locacion segun el encabezado de la toma, evento
  //    sonoro solo si el momento lo nombra, musica con su
  //    razon).
  // Los clips legados conservan su derivacion anterior
  // intacta (extraccion del texto o declaracion de hueco).
  const esDesglose = c.desglose === true;
  const mismoTomaAnterior = anterior && Number(anterior.toma || 1) === Number(c.toma || 1) ? anterior : null;
  const textoPropio = `${texto}\n${dialogoClip.map((d) => d.linea || "").join("\n")}`;
  const textoAnterior = mismoTomaAnterior ? `${mismoTomaAnterior.prompt || ""}\n${mismoTomaAnterior.descripcion || ""}` : "";
  let intencion = extraerIntencion(textoPropio);
  let intencionOrigen = intencion ? "del momento" : "";
  if (!intencion && textoAnterior) {
    intencion = extraerIntencion(textoAnterior);
    if (intencion) intencionOrigen = "heredada del momento anterior";
  }
  // Patrones conservadores de reaccion escrita: solo lo
  // que el guion dice que otro cuerpo hace al escuchar.
  const PATRONES_REACCION = [
    /voltean a ver[^.;]*/i,
    /se percatan[^.;]*/i,
    /ojos se llenan[^.;]*/i,
    /se llenan de l[aá]grimas[^.;]*/i,
    /se r[ií]en[^.;]*/i,
    /reacciona[^.;]*/i,
    /lo sigue con la mirada[^.;]*/i,
    /la sigue con la mirada[^.;]*/i,
    /se burla ri[eé]ndose[^.;]*/i,
    /reacciones de sus miradas[^.;]*/i,
  ];
  const buscarReaccion = (t) => {
    for (const p of PATRONES_REACCION) {
      const m = String(t || "").match(p);
      if (m) return m[0].trim();
    }
    return "";
  };
  let reaccion = buscarReaccion(textoPropio);
  let reaccionOrigen = reaccion ? "del momento" : "";
  if (!reaccion && textoAnterior) {
    reaccion = buscarReaccion(textoAnterior);
    if (reaccion) reaccionOrigen = "del momento anterior";
  }
  // [ESPECIALISTAS P1, 2026-12-07] Tres campos mas, con
  // la misma disciplina conservadora (lo escrito manda;
  // lo no escrito queda vacio o declarado, nunca
  // inventado):
  //  - gestoClave y registro (skill cine-actuacion): el
  //    gesto corporal escrito del momento y el registro
  //    emocional de la interpretacion — de las
  //    acotaciones y verbos del propio momento, y el
  //    registro tambien de la intencion ya extraida
  //    (tabla declarada). Sin herencia del momento
  //    anterior: el cuerpo de este momento es el suyo.
  //  - tratamiento (skill cine-escenas-sensibles): como
  //    se filma la situacion sensible, derivado SOLO de
  //    las marcas escritas de direccion o del modo
  //    IMPLICACION del clip; sin marca, «directo».
  //  - look (skill cine-color-look): la carta del
  //    proyecto (ajustes.look) heredada por cada plan; si
  //    el proyecto no la declara, la carta neutra por
  //    defecto, declarada como default.
  // Y el AJUSTE DEL DIRECTOR (herramienta
  // estudio_ajustar_clip): lo que el director corrigio a
  // mano sobre un plan previo (plan.ajusteDirector) manda
  // sobre la derivacion, con el origen declarado — el
  // mismo mecanismo que el encuadre ya usa.
  let gestoClave = extraerGestoClave(textoPropio);
  let gestoClaveOrigen = gestoClave ? "del momento" : "";
  let registro = extraerRegistro(textoPropio, "");
  let registroOrigen = registro ? "del momento" : "";
  if (!registro) {
    registro = extraerRegistro("", intencion);
    if (registro) registroOrigen = intencionOrigen === "heredada del momento anterior" ? "de la intencion heredada" : "de la intencion del momento";
  }
  const tratDerivado = extraerTratamiento(textoPropio, c);
  let tratamiento = tratDerivado.tratamiento;
  let tratamientoRazon = tratDerivado.razon;
  const lookProyecto = lookDelProyecto(estado);
  let look;
  let lookOrigen;
  if (lookProyecto) {
    look = lookProyecto;
    lookOrigen = "de la carta del proyecto (ajustes)";
  } else {
    look = LOOK_NEUTRO;
    lookOrigen = "carta neutra por defecto";
    noEspecificado.push("look: el proyecto no declara su carta de look en ajustes; se aplica la carta neutra por defecto (luz natural, paleta sobria y contenida, contraste suave, textura fotorrealista) — es un default declarado, no una eleccion del director ni del usuario");
  }
  const ajusteDirectorPrevio = (c.plan && c.plan.ajusteDirector && typeof c.plan.ajusteDirector === "object") ? c.plan.ajusteDirector : null;
  if (ajusteDirectorPrevio) {
    if (["directo", "sugerido", "elidido"].includes(ajusteDirectorPrevio.tratamiento)) {
      tratamientoRazon = `Ajuste del director sobre la derivacion («${tratamiento}»): queda el suyo. ${tratamientoRazon}`;
      tratamiento = ajusteDirectorPrevio.tratamiento;
    }
    if (typeof ajusteDirectorPrevio.registro === "string" && ajusteDirectorPrevio.registro.trim()) {
      registro = ajusteDirectorPrevio.registro.trim();
      registroOrigen = "ajuste del director";
    }
    if (typeof ajusteDirectorPrevio.gestoClave === "string" && ajusteDirectorPrevio.gestoClave.trim()) {
      gestoClave = ajusteDirectorPrevio.gestoClave.trim();
      gestoClaveOrigen = "ajuste del director";
    }
  }
  const mEnc = texto.match(/(primer plano|plano general|plano medio|plano americano|contrapicado|picado|cenital|plano detalle|travelling|zoom)/i);
  let encuadre;
  let encuadreSugerido = "";
  let encuadreRazon = "";
  let sonido;
  if (esDesglose) {
    // — Encuadre sugerido (gramatica de la skill de
    // direccion de escena, reglas pequenas y declaradas).
    const esPrimeroDeLaToma = !mismoTomaAnterior && (Number(i) === 0 || !anterior || Number(anterior.toma || 1) !== Number(c.toma || 1));
    if (!dialogoClip.length && esPrimeroDeLaToma) {
      encuadreSugerido = "Plano general";
      encuadreRazon = "Sugerido por la skill de direccion de escena: el momento abre la toma sin dialogo — plano general para establecer la geografia y las relaciones espaciales antes de acercarse.";
    } else if (dialogoClip.length) {
      const turnosPrevios = clips.slice(0, Number(i)).filter((cc) => Number(cc.toma || 1) === Number(c.toma || 1) && cc.desglose === true && normalizarDialogoClip(cc.dialogo).length).length;
      encuadreSugerido = turnosPrevios % 2 === 0 ? "Plano medio" : "Plano medio corto";
      encuadreRazon = `Sugerido por la skill de direccion de escena: turno de dialogo ${turnosPrevios + 1} de la toma — ${encuadreSugerido.toLowerCase()}, en alternancia para no repetir tamano sin razon; el dialogo vive en los medios.`;
    } else if (/\b(se dirige|se acerca|camina|cruza|llega|se aproxima|entra|sale|corriendo|se levanta|va hacia|se retira|se marcha|regresa)\b/i.test(texto)) {
      encuadreSugerido = "Plano entero";
      encuadreRazon = "Sugerido por la skill de direccion de escena: el momento es desplazamiento corporal — plano entero, el cuerpo completo en cuadro con su trayecto.";
    } else if (reaccion || /observ/i.test(texto)) {
      if (/rostro|mirada|ojos|l[aá]grimas/i.test(texto)) {
        encuadreSugerido = "Primer plano";
        encuadreRazon = "Sugerido por la skill de direccion de escena: reaccion pura (rostro, mirada) — primer plano, camara estable; la reaccion ES el momento.";
      } else {
        encuadreSugerido = "Plano medio";
        encuadreRazon = "Sugerido por la skill de direccion de escena: momento de observacion o reaccion en relacion con la escena — plano medio.";
      }
    } else {
      encuadreSugerido = "Plano medio";
      encuadreRazon = "Sugerido por la skill de direccion de escena: momento silencioso en el cuerpo de la escena — plano medio, el tamano de la relacion entre personajes.";
    }
    // El final: el texto del momento manda si nombra un
    // encuadre; despues, el ajuste del director sobre un
    // plan previo (su encuadre difiere de la sugerencia
    // que ese plan traia); al final, la sugerencia.
    const ajusteDirector = c.plan && c.plan.encuadreSugerido && c.plan.encuadre && c.plan.encuadre !== c.plan.encuadreSugerido
      ? String(c.plan.encuadre) : "";
    if (mEnc) {
      encuadre = mEnc[1];
      encuadreRazon = `El propio texto del momento nombra el encuadre («${mEnc[1]}»): manda el guion sobre la sugerencia («${encuadreSugerido}»).`;
    } else if (ajusteDirector) {
      encuadre = ajusteDirector;
      encuadreRazon = `El director ajusto el encuadre sobre la sugerencia («${encuadreSugerido}»): queda el suyo. ${encuadreRazon}`;
    } else {
      encuadre = encuadreSugerido;
    }
    // — Nota de sonido (los 3 datos de la skill de
    // sonido). El ambiente sale del ENCABEZADO de la toma
    // con un mapa pequeno y declarado; el evento, solo si
    // el texto del momento lo nombra; la musica, con su
    // razon (la generacion del clip va sin musica: el
    // motivo es nota de montaje).
    const encabezado = encabezadoDeToma(root, c.toma || 1);
    const enc = encabezado.toLowerCase();
    let baseAmbiente = "ambiente de la locacion de la toma";
    if (/alberca|casa de playa|playa/.test(enc)) baseAmbiente = "alberca y casa de playa";
    else if (/plazuela|plaza|rosales/.test(enc)) baseAmbiente = "plazuela, plaza abierta de Culiacán";
    else if (/catedral|marcha/.test(enc)) baseAmbiente = "catedral y calle, multitud de la marcha";
    else if (/restaurante/.test(enc)) baseAmbiente = "restaurante, ambiente de trabajo";
    else if (/bar/.test(enc)) baseAmbiente = "bar, musica motivada del local bajo la palabra";
    else if (/bodega/.test(enc)) baseAmbiente = "bodega, eco de espacio grande";
    else if (/calle/.test(enc)) baseAmbiente = "calle de Culiacán";
    else if (/casa|cuarto|comedor|departamento|int\./.test(enc)) baseAmbiente = "interior domestico, la casa en silencio";
    const mHora = encabezado.match(/(tarde-noche|madrugada|mediod[ií]a|d[ií]a|tarde|noche)/i);
    const ambiente = mHora ? `${baseAmbiente}, ${mHora[1].toLowerCase()}` : baseAmbiente;
    const EVENTOS_SONOROS = [
      [/voces inaudibles/i, "voces inaudibles al otro lado de la calle"],
      [/\bpelota\b/i, "la pelota en juego"],
      [/tel[eé]fono/i, "el telefono que suena"],
      [/\bpuerta\b/i, "la puerta"],
      [/\bpasos\b/i, "pasos"],
      [/\bvasos?\b/i, "vasos sobre la mesa"],
      [/\bgrito\b|gritando/i, "un grito"],
      [/\bgolpe\b/i, "el golpe"],
      [/sirena/i, "sirena lejana"],
      [/bandera/i, "banderas al viento"],
      [/multitud/i, "la multitud"],
    ];
    let evento = "";
    for (const [patron, nombre] of EVENTOS_SONOROS) {
      if (patron.test(texto)) { evento = nombre; break; }
    }
    const esUltimoDeLaToma = !clips[Number(i) + 1] || Number(clips[Number(i) + 1].toma || 1) !== Number(c.toma || 1);
    let musica;
    let razonMusica;
    if (dialogoClip.length) {
      musica = "sin música";
      razonMusica = "Manda la palabra del momento: el dialogo va al frente y sin cama musical (skill de sonido).";
    } else if (esPrimeroDeLaToma || esUltimoDeLaToma) {
      musica = "motivo sobrio";
      razonMusica = "Momento silencioso de apertura o cierre de la toma: el motivo sobrio de Javier puede entrar EN MONTAJE; la generacion del clip va sin musica (skill de sonido).";
    } else {
      musica = "sin música";
      razonMusica = "Momento silencioso dentro de la escena: mandan el ambiente y el evento sonoro, sin cama musical (skill de sonido).";
    }
    sonido = { ambiente, evento, musica, razonMusica };
  } else {
    encuadre = mEnc ? mEnc[1] : "";
    if (!encuadre) noEspecificado.push("encuadre: el guion no lo nombra para este plano");
    const mSon = texto.match(/[^.\n]*(musica|música|ambiente|silencio|sonido|ruido)[^.\n]*/i);
    sonido = mSon ? mSon[0].trim() : "";
    if (!sonido) noEspecificado.push("sonido: el guion no lo especifica para este plano");
  }
  // [PALABRAS HABLADAS, 2026-12-07] La duracion se calcula
  // con lo que la voz DICE: los segmentos entre parentesis
  // de una linea son acotaciones (accion: «(lo toma del
  // brazo lo jalonea)», «(llega Josué)»), no voz, y antes
  // de contar se retiran. La linea que viaja al prompt
  // sigue verbatim COMPLETA, con sus parentesis como
  // direccion de accion; solo el conteo cambia. Un token
  // sin letras ni digitos (la puntuacion suelta que queda
  // al retirar una acotacion) tampoco es una palabra.
  const contarPalabras = (lineasDlg) => lineasDlg.reduce((n, d) => n + String(d.linea || "")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length, 0);
  const duracionBase = Number(c.duracion) || 0;
  let duracionSugerida;
  let razonDuracion;
  if (c.desglose === true) {
    // [DESGLOSE POR MOMENTOS, 2026-12-07] El plan de un
    // momento presupuesta SOLO lo que este momento dice:
    // su unica linea (dialogoClip) a velocidad natural,
    // con el piso de la duracion del storyboard (la util
    // del modelo). El dialogo de la toma JAMAS infla este
    // plan: esa fue la sugerida de 43 s por clip que Luis
    // rechazo — ningun momento la vuelve a producir.
    const palabrasClip = contarPalabras(dialogoClip);
    const segundosClip = palabrasClip ? Math.max(4, Math.ceil(palabrasClip / 2.4)) : 0;
    // La sugerida sube al escalon util del modelo (pasos
    // de 5 s: 10, 15): ~14 s hablados piden el escalon de
    // 15, no un 14 que el flujo no produce.
    duracionSugerida = segundosClip ? Math.max(duracionBase, Math.ceil(segundosClip / 5) * 5) : duracionBase;
    razonDuracion = dialogoClip.length
      ? `Momento con una sola linea propia (${palabrasClip} palabras habladas): necesita ~${segundosClip} s para decirse a velocidad natural; la duracion sugerida es ${duracionSugerida} s, la util del modelo (minimo 10 s en H3). El dialogo de la toma no se reparte en este plan.${duracionSugerida > 15 ? " OJO: ni al maximo del modelo (15 s) la linea cabe a velocidad natural: este momento pide partirse en dos, no apretar la voz." : ""}`
      : "Momento sin dialogo: el desglose leyo la toma entera y este momento no trae linea; la duracion es la del storyboard, la util del modelo (minimo 10 s en H3).";
  } else {
    const palabras = contarPalabras(dialogo);
    const segundosDialogo = palabras ? Math.max(4, Math.ceil(palabras / 2.4)) : 0;
    duracionSugerida = Math.max(duracionBase, segundosDialogo);
    razonDuracion = dialogo.length
      ? `El dialogo (${palabras} palabras) necesita ~${segundosDialogo} s para decirse completo; la duracion sugerida es ${duracionSugerida} s.${duracionSugerida > 15 ? " OJO: el dialogo es el de la toma completa y supera el maximo por clip del motor de video (15 s): se reparte entre los planos de la toma, no cabe en uno solo." : ""}`
      : "Sin dialogo identificado: se conserva la duracion del storyboard.";
  }
  const revisionPosterior = [
    "La identidad de cada personaje coincide con su retrato de la biblia",
    "El dialogo se dice completo y verbatim, sin cortes",
    "Continuidad con el plano anterior: posiciones, vestuario y objetos",
    "El encuadre y la accion son los de este plan",
    "El sonido y el ambiente corresponden a la locacion",
  ];
  // [CUMPLIMIENTO — SKILL CINE-ESCENAS-SENSIBLES,
  // 2026-12-07] Si el tratamiento final no es directo, la
  // revision gana el punto OBLIGATORIO de cumplimiento:
  // el clip generado se juzga contra el tratamiento
  // declarado, no contra el gusto del momento. (El punto
  // legado del modo IMPLICACION queda para cualquier
  // camino donde el tratamiento final sea directo.)
  if (tratamiento !== "directo") {
    revisionPosterior.push(tratamiento === "elidido"
      ? "Cumplimiento obligatorio (escenas sensibles): el tratamiento «elidido» se respeta — el acto no aparece en ninguna imagen; solo el antes y el despues, sin sexualizar a ningun menor ni representar el acto"
      : "Cumplimiento obligatorio (escenas sensibles): el tratamiento «sugerido» se respeta — la situacion se sugiere por implicacion (rostro, puerta, objeto, sonido), jamas se muestra el acto");
  } else if (c.modo === "IMPLICACION") {
    revisionPosterior.push("La situacion fuerte queda sugerida, nunca mostrada");
  }
  return {
    codigo,
    accion: String(c.descripcion || ""),
    encuadre,
    encuadreSugerido,
    encuadreRazon,
    intencion,
    intencionOrigen,
    reaccion,
    reaccionOrigen,
    gestoClave,
    gestoClaveOrigen,
    registro,
    registroOrigen,
    tratamiento,
    tratamientoRazon,
    look,
    lookOrigen,
    ...(ajusteDirectorPrevio ? { ajusteDirector: { ...ajusteDirectorPrevio } } : {}),
    referencias: {
      personajes,
      locacion: loc ? { nombre: loc.nombre, referencia: loc.referencia, enDisco: estadoEnDisco(root, loc.referencia) } : null,
      planoAnterior: anterior ? { fotograma: String(anterior.fotograma || ""), fotogramaEnDisco: estadoEnDisco(root, anterior.fotograma) } : null,
    },
    dialogo,
    dialogoClip,
    sonido,
    duracion: duracionBase,
    duracionSugerida,
    razonDuracion,
    promptFotograma: String(c.prompt || ""),
    modo: c.modo === "IMPLICACION" ? "IMPLICACION" : "DIRECTA",
    revisionPosterior,
    pendientes: Array.isArray(anterior?.revision?.pendientes) ? [...anterior.revision.pendientes] : [],
    noEspecificado,
    limites: "El plan no garantiza esos resultados: el motor puede desviarse; la revision posterior lo comprueba.",
    generadoEn: new Date().toISOString(),
  };
}

// [AJUSTE DEL DIRECTOR SOBRE EL PLAN, 2026-12-07] La
// via determinista para corregir a mano los campos que
// construirPlanClip deriva del guion (tratamiento,
// registro, gestoClave): la correccion queda en
// plan.ajusteDirector y construirPlanClip la aplica
// sobre la derivacion en cada regeneracion, con el
// origen declarado — el mismo mecanismo con el que el
// encuadre ya conserva el ajuste del director. Pasar un
// campo en cadena vacia RETIRA su ajuste y vuelve la
// derivacion. La herramienta estudio_ajustar_clip es la
// puerta del director; esta funcion es la cirugia.
function ajustarClip(root, indice, cambios = {}) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  const i = Number(indice);
  if (!Number.isInteger(i) || i < 0 || i >= clips.length) {
    return { ok: false, error: `No existe el clip ${indice} (hay ${clips.length}).` };
  }
  const c = clips[i];
  const dados = {};
  if (Object.prototype.hasOwnProperty.call(cambios, "tratamiento")) {
    const v = String(cambios.tratamiento ?? "").trim().toLowerCase();
    if (v && !["directo", "sugerido", "elidido"].includes(v)) {
      return { ok: false, error: `Tratamiento no valido: «${cambios.tratamiento}» (directo, sugerido o elidido; cadena vacia retira el ajuste).` };
    }
    dados.tratamiento = v;
  }
  for (const campo of ["registro", "gestoClave"]) {
    if (Object.prototype.hasOwnProperty.call(cambios, campo)) {
      if (typeof cambios[campo] !== "string") {
        return { ok: false, error: `El campo ${campo} debe ser texto (cadena vacia retira el ajuste).` };
      }
      dados[campo] = cambios[campo].trim().slice(0, 200);
    }
  }
  if (!Object.keys(dados).length) {
    return { ok: false, error: "Nada que ajustar: declara tratamiento, registro o gestoClave." };
  }
  if (!c.plan) c.plan = construirPlanClip(root, estado, i);
  if (!c.plan) return { ok: false, error: "No se pudo construir el plan del clip." };
  const ajuste = { ...(c.plan.ajusteDirector || {}) };
  for (const [k, v] of Object.entries(dados)) {
    if (v) ajuste[k] = v;
    else delete ajuste[k];
  }
  c.plan.ajusteDirector = ajuste;
  // El plan vigente se reconstruye UNA vez, por la unica
  // via que aplica ajustes: construirPlanClip.
  const plan = construirPlanClip(root, estado, i);
  if (!plan) return { ok: false, error: "No se pudo reconstruir el plan del clip." };
  c.plan = plan;
  guardarEstado(root, estado);
  return { ok: true, indice: i, ajusteDirector: { ...ajuste }, plan };
}

function generarPlanes(root, opciones = {}) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  if (!clips.length) return { ok: false, error: "El storyboard no tiene clips: primero va el storyboard." };
  const tomaFiltro = Number(opciones.toma) || 0;
  let generados = 0;
  let conDialogo = 0;
  const codigos = [];
  clips.forEach((c, i) => {
    if (tomaFiltro && Number(c.toma || 1) !== tomaFiltro) return;
    const plan = construirPlanClip(root, estado, i);
    if (!plan) return;
    c.plan = plan;
    generados += 1;
    if (plan.dialogo.length) conDialogo += 1;
    codigos.push(plan.codigo);
  });
  if (!generados) return { ok: false, error: `Ningun clip pertenece a la toma ${tomaFiltro}.` };
  guardarEstado(root, estado);
  return { ok: true, generados, conDialogo, codigos, estado };
}

// [RUTA DIRECTA DE PREPARACION, 2026-12-07] Desglosar una
// toma por momentos y generar sus planes es calculo puro
// sobre el estado: en codigo tarda milisegundos. Pedirlo
// por el chat lo volvia una expedicion del agente —
// explorar archivos, delegar subagentes, buscar planes en
// rutas que no existen — alrededor de una operacion ya
// determinista (juicio en vivo de Luis). Esta es la MISMA
// composicion que ejecutan las herramientas del agente
// (estudio_desglosar_toma + estudio_generar_planes), sin
// agente: la ruta que llaman los botones del panel por
// IPC. Los conteos con dialogo / silenciosos salen de los
// momentos mismos (su unica linea o su ausencia), no del
// dialogo de la toma que el plan conserva como contexto.
function tomasDelGuion(root) {
  try {
    const g = leerGuion(root);
    if (!g.ok || !g.texto) return [];
    const vistas = new Set();
    for (const linea of String(g.texto).split(/\r?\n/)) {
      const mToma = linea.match(/^\s*Toma\s+(\d+)\s*[.:\-]?\s*(.*)$/i);
      if (mToma) vistas.add(Number(mToma[1]));
    }
    return [...vistas].sort((a, b) => a - b);
  } catch { return []; }
}

function prepararToma(root, numeroToma) {
  const n = Number(numeroToma);
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: "Numero de toma no valido." };
  const d = desglosarToma(root, n);
  if (!d.ok) return { ok: false, toma: n, error: d.error };
  const g = guardarDesgloseToma(root, n, d.momentos);
  if (!g.ok) return { ok: false, toma: n, error: g.error };
  const p = generarPlanes(root, { toma: n });
  if (!p.ok) return { ok: false, toma: n, error: p.error };
  const conDialogo = d.momentos.filter((m) => (m.dialogo || []).length).length;
  return {
    ok: true,
    toma: n,
    momentos: g.momentos,
    reemplazados: g.reemplazados,
    planes: p.generados,
    conDialogo,
    silenciosos: g.momentos - conDialogo,
    codigos: p.codigos,
  };
}

function prepararGuion(root) {
  const tomas = tomasDelGuion(root);
  if (!tomas.length) {
    return { ok: false, error: "El guion oficial no declara tomas (o el proyecto aun no tiene guion cargado)." };
  }
  const porToma = [];
  let momentos = 0;
  let planes = 0;
  let conDialogo = 0;
  let silenciosos = 0;
  let fallidas = 0;
  for (const n of tomas) {
    const r = prepararToma(root, n);
    porToma.push(r);
    if (r.ok) {
      momentos += r.momentos;
      planes += r.planes;
      conDialogo += r.conDialogo;
      silenciosos += r.silenciosos;
    } else {
      fallidas += 1;
    }
  }
  if (!momentos) return { ok: false, tomas: tomas.length, porToma, fallidas, error: "Ninguna toma del guion pudo prepararse." };
  return { ok: true, tomas: tomas.length, porToma, momentos, planes, conDialogo, silenciosos, fallidas };
}

// [FASE 3 — LA COMPUERTA DE AUTORIZACION, 2026-12-05]
// Ningun paso pagado (fotograma con fal, video con Buzzy)
// corre sin autorizacion registrada. La cotizacion es
// determinista y se presenta ANTES: motor, modelo y costo
// estimado por paso, con la duracion sugerida del plan.
// Modo del proyecto (ajustes.modoAutorizacion): "ask" (el
// default: cada paso pagado exige una autorizacion previa
// para ese clip y ese paso; se consume al usarse) o "auto"
// (el paso corre y la autorizacion queda registrada como
// automatica: la autonomia es una eleccion del usuario,
// nunca un descuido del sistema). Las tarifas de video
// son las del catalogo de Buzzy observado el 2026-12-03 y
// se declaran ESTIMADAS: el cobro real lo confirma el
// motor al generar.
const TARIFAS_VIDEO_BUZZY = { "480p": 11.2, "720p": 22.4, "1080p": 41.6 };

function cotizarClip(root, estado, i) {
  const clips = estado?.storyboard?.clips || [];
  const c = clips[Number(i)];
  if (!c) return null;
  const plan = c.plan || construirPlanClip(root, estado, Number(i));
  const calidad = String(estado?.ajustes?.calidad || "720p");
  const tarifa = TARIFAS_VIDEO_BUZZY[calidad] || TARIFAS_VIDEO_BUZZY["720p"];
  // [CORRECCION EN VIVO, 2026-12-05] La cotizacion refleja lo
  // que la herramienta REALMENTE pediria: la duracion del
  // storyboard o la sugerida por el dialogo, con el TOPE del
  // modelo (Seedance 2.0 llega a 15 s por clip). La primera
  // cotizacion en vivo mostro 43 s por clip (el dialogo de la
  // toma entera aplicado a cada plano) y ~963 creditos por
  // video: un costo que la generacion real jamas cobraria.
  const DURACION_MAX_VIDEO = 15;
  const duracionPedida = Math.max(Number(c.duracion) || 0, Number(plan?.duracionSugerida) || 0);
  const duracion = Math.min(duracionPedida || 5, DURACION_MAX_VIDEO);
  const notaDuracion = duracionPedida > DURACION_MAX_VIDEO
    ? `La duracion sugerida (${duracionPedida} s, por el dialogo de la toma) supera el maximo del modelo (${DURACION_MAX_VIDEO} s por clip): la cotizacion usa ${DURACION_MAX_VIDEO} s, que es lo que la generacion pediria.`
    : "";
  return {
    codigo: plan?.codigo || "",
    pasos: [
      {
        paso: "fotograma",
        motor: "fal",
        modelo: "flux-pro/kontext/max/multi + pase de identidad google/nano-banana-2.1/edit",
        costo: "2 llamadas de imagen de fal (el pase ≈ $0.04 USD; la composicion, la tarifa fal vigente)",
        listo: estadoEnDisco(root, c.fotograma) !== "ok",
      },
      {
        paso: "video",
        motor: "Buzzy",
        modelo: "Seedance 2.0 (el modelo concreto lo resuelve el catalogo al generar)",
        resolucion: calidad,
        duracion,
        duracionSugerida: duracionPedida || duracion,
        notaDuracion,
        creditosEstimados: Math.round(tarifa * duracion * 10) / 10,
        costo: `≈ ${Math.round(tarifa * duracion * 10) / 10} creditos de Buzzy (estimado: ${tarifa} creditos/s a ${calidad}, catalogo observado el 2026-12-03)`,
        listo: estadoEnDisco(root, c.fotograma) === "ok" && estadoEnDisco(root, c.video) !== "ok",
      },
    ],
  };
}

function registrarAutorizacion(root, datos = {}) {
  const estado = leerEstado(root);
  if (!Array.isArray(estado.autorizaciones)) estado.autorizaciones = [];
  const registro = {
    id: `aut-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    indice: Number(datos.indice),
    paso: String(datos.paso || ""),
    motor: String(datos.motor || ""),
    modelo: String(datos.modelo || ""),
    costoDeclarado: String(datos.costoDeclarado || ""),
    modo: datos.modo === "auto" ? "auto" : "ask",
    en: new Date().toISOString(),
    consumidaEn: null,
  };
  estado.autorizaciones.push(registro);
  guardarEstado(root, estado);
  return { ok: true, autorizacion: registro };
}

function verificarCompuerta(root, { indice, paso, consumir = true } = {}) {
  const estado = leerEstado(root);
  const modo = estado?.ajustes?.modoAutorizacion === "auto" ? "auto" : "ask";
  if (modo === "auto") {
    registrarAutorizacion(root, { indice, paso, modo: "auto" });
    return { permitido: true, modo };
  }
  const lista = Array.isArray(estado.autorizaciones) ? estado.autorizaciones : [];
  const vigente = lista.find((a) => Number(a.indice) === Number(indice) && a.paso === paso && !a.consumidaEn);
  if (vigente) {
    // [CONSUMO EN DOS TIEMPOS, 2026-12-06] Con consumir:false
    // la compuerta solo MIRA: el llamador consume despues con
    // consumirAutorizacion, cuando su operacion ya existe (el
    // trabajo encolado). Antes el consumo era al verificar, y
    // un intento que colgaba despues (la generacion local por
    // un tunel lento) quemaba la autorizacion y dejaba al
    // reintento muriendo en la compuerta — la espiral probada
    // en vivo el 2026-12-06. El default sigue siendo consumir,
    // como juzgaron las rutas de fal y Buzzy.
    if (consumir === false) return { permitido: true, modo, autorizacion: vigente.id, sinConsumir: true };
    vigente.consumidaEn = new Date().toISOString();
    guardarEstado(root, estado);
    return { permitido: true, modo, autorizacion: vigente.id };
  }
  const cotizacion = cotizarClip(root, estado, Number(indice));
  const pasoCotizado = cotizacion?.pasos?.find((p) => p.paso === paso);
  return {
    permitido: false,
    modo,
    cotizacion,
    error: `COMPUERTA DE AUTORIZACION: el paso «${paso}» del clip ${Number(indice) + 1} es pagado y este proyecto esta en modo Ask (aprobar antes de generar). Cotizacion: motor ${pasoCotizado?.motor || "?"}, modelo ${pasoCotizado?.modelo || "?"}, costo ${pasoCotizado?.costo || "?"}. Presenta la cotizacion al usuario y, solo con su aprobacion, registra la autorizacion con estudio_autorizar (indice ${Number(indice)}, paso «${paso}») y vuelve a intentar. No se gasto nada.`,
  };
}

// Segundo tiempo del consumo en dos tiempos: marca consumida
// la autorizacion vigente de (indice, paso) y la devuelve, o
// null si ya no hay ninguna vigente. En modo Auto no hay nada
// que consumir (verificarCompuerta registra la automatica al
// dejar pasar) y devuelve null sin error.
function consumirAutorizacion(root, { indice, paso } = {}) {
  const estado = leerEstado(root);
  const lista = Array.isArray(estado.autorizaciones) ? estado.autorizaciones : [];
  const vigente = lista.find((a) => Number(a.indice) === Number(indice) && a.paso === paso && !a.consumidaEn);
  if (!vigente) return null;
  vigente.consumidaEn = new Date().toISOString();
  guardarEstado(root, estado);
  return vigente;
}

// [PIPELINE DE CINE — FASE 1, 2026-12-02] El rediseno aprobado por
// Luis: la sesion de cine deja de ser una conversacion con
// herramientas sueltas y pasa a ser un pipeline con estado. Estas
// tres piezas son su base: la integridad de los activos (cada
// referencia del estado se verifica contra el disco — la enfermedad
// que dejo las 13 locaciones «no estan en el disco»), la reparacion
// por nombre (el sistema re-apunta lo que el disco si tiene, en vez
// de scripts manuales) y la etapa del pipeline derivada del estado,
// para que el director siempre sepa donde va la produccion.
function rutaEnProyecto(root, ruta) {
  const limpia = String(ruta || "").trim().replace(/\//g, path.sep);
  if (!limpia) return "";
  return path.normalize(path.isAbsolute(limpia) ? limpia : path.join(String(root || ""), limpia));
}

function estadoEnDisco(root, ruta) {
  if (!String(ruta || "").trim()) return "sin-registrar";
  return fs.existsSync(rutaEnProyecto(root, ruta)) ? "ok" : "no-esta-en-el-disco";
}

function verificarActivos(root) {
  const estado = leerEstado(root);
  const personajes = (estado.biblia || []).map((p) => ({
    nombre: p.nombre,
    retrato: estadoEnDisco(root, p.retrato),
    hoja: estadoEnDisco(root, p.hoja),
  }));
  const locaciones = (estado.locaciones || []).map((l) => ({
    nombre: l.nombre,
    referencia: estadoEnDisco(root, l.referencia),
  }));
  const conteoPorToma = {};
  const clips = (estado.storyboard?.clips || []).map((c, i) => {
    const toma = c.toma || 1;
    conteoPorToma[toma] = (conteoPorToma[toma] || 0) + 1;
    return {
      indice: i,
      id: `T${String(toma).padStart(2, "0")}-C${String(conteoPorToma[toma]).padStart(2, "0")}`,
      fotograma: estadoEnDisco(root, c.fotograma),
      video: estadoEnDisco(root, c.video),
    };
  });
  const contar = (lista, claves) => {
    let ok = 0, faltan = 0;
    for (const item of lista) for (const k of claves) {
      if (item[k] === "ok") ok += 1;
      else if (item[k] === "no-esta-en-el-disco") faltan += 1;
    }
    return { ok, faltanEnDisco: faltan };
  };
  return {
    personajes,
    locaciones,
    clips,
    totales: {
      personajes: contar(personajes, ["retrato", "hoja"]),
      locaciones: contar(locaciones, ["referencia"]),
      clips: contar(clips, ["fotograma", "video"]),
    },
  };
}

function normalizarNombreActivo(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function repararReferencias(root) {
  const estado = leerEstado(root);
  const dirAssets = path.join(String(root || ""), "public", "assets");
  // Recorrido RECURSIVO: las placas reales de Violeta viven en
  // public/assets/locations/ — un escaneo plano no las veia y la
  // reparacion habria declarado irreparable lo que si existe.
  const archivos = [];
  const caminar = (dir, prefijo) => {
    if (!fs.existsSync(dir)) return;
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entrada.isDirectory()) caminar(path.join(dir, entrada.name), `${prefijo}${entrada.name}/`);
      else if (/\.(png|jpe?g|webp)$/i.test(entrada.name)) {
        archivos.push({ rel: `public/assets/${prefijo}${entrada.name}`, base: entrada.name, abs: path.join(dir, entrada.name) });
      }
    }
  };
  caminar(dirAssets, "");
  const usados = new Set();
  const registrarUso = (ruta) => { if (String(ruta || "").trim() && estadoEnDisco(root, ruta) === "ok") usados.add(rutaEnProyecto(root, ruta).toLowerCase()); };
  for (const p of estado.biblia || []) { registrarUso(p.retrato); registrarUso(p.hoja); }
  for (const l of estado.locaciones || []) registrarUso(l.referencia);
  for (const c of estado.storyboard?.clips || []) registrarUso(c.fotograma);

  const PARADA = new Set(["la", "el", "de", "del", "los", "las", "un", "una", "en", "image", "img", "foto", "retrato", "locacion", "placa", "hoja"]);
  const tokensDe = (s) => normalizarNombreActivo(s).split(" ").filter((t) => t && !/^\d+$/.test(t) && !PARADA.has(t));
  const coincide = (nombre, base) => {
    // Por TOKENS (sin articulos ni palabras de relleno): la placa
    // real «image-locacion-calle-culiacan-tarde-....jpg» tiene que
    // casar con la locacion «La calle» aunque el nombre no sea
    // subcadena del archivo.
    const n = tokensDe(nombre);
    const a = tokensDe(base.replace(/\.[^.]+$/, ""));
    if (!n.length || !a.length) return false;
    const setA = new Set(a);
    const setN = new Set(n);
    return n.every((t) => setA.has(t)) || a.every((t) => setN.has(t));
  };
  const buscar = (nombre) => {
    const candidatos = archivos.filter((f) => coincide(nombre, f.base) && !usados.has(f.abs.toLowerCase()));
    return candidatos.length === 1 ? candidatos[0] : null;
  };

  const reparados = [];
  const sinReparar = [];
  const retratosOk = {};
  const referenciasOk = {};
  for (const p of estado.biblia || []) {
    if (estadoEnDisco(root, p.retrato) === "no-esta-en-el-disco") {
      const f = buscar(p.nombre);
      if (f) { retratosOk[p.nombre] = f.rel; usados.add(f.abs.toLowerCase()); reparados.push({ tipo: "retrato", nombre: p.nombre, antes: p.retrato, ahora: f.rel }); }
      else sinReparar.push({ tipo: "retrato", nombre: p.nombre, referencia: p.retrato });
    }
    if (estadoEnDisco(root, p.hoja) === "no-esta-en-el-disco") {
      const f = buscar(p.nombre);
      if (f) { guardarHoja(root, p.nombre, f.rel); usados.add(f.abs.toLowerCase()); reparados.push({ tipo: "hoja", nombre: p.nombre, antes: p.hoja, ahora: f.rel }); }
      else sinReparar.push({ tipo: "hoja", nombre: p.nombre, referencia: p.hoja });
    }
  }
  for (const l of estado.locaciones || []) {
    if (estadoEnDisco(root, l.referencia) === "no-esta-en-el-disco") {
      const f = buscar(l.nombre);
      if (f) { referenciasOk[l.nombre] = f.rel; usados.add(f.abs.toLowerCase()); reparados.push({ tipo: "placa", nombre: l.nombre, antes: l.referencia, ahora: f.rel }); }
      else sinReparar.push({ tipo: "placa", nombre: l.nombre, referencia: l.referencia });
    }
  }
  if (Object.keys(retratosOk).length || Object.keys(referenciasOk).length) guardarRetratos(root, retratosOk, referenciasOk);
  return { reparados, sinReparar, archivosEnDisco: archivos.length };
}

function resumenPipeline(root) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  let etapa = "sin-guion";
  if (estado.guion?.archivo || estado.guion?.nombreOriginal) etapa = "desglose";
  if ((estado.biblia || []).length) etapa = "biblia";
  if (clips.length) etapa = "storyboard";
  if (clips.length && clips.some((c) => c.fotograma)) etapa = "fotogramas";
  if (clips.length && clips.every((c) => c.video)) etapa = "videos";
  if (estado.montaje?.ruta) etapa = "montaje";
  return {
    etapa,
    storyboardAprobado: Boolean(estado.storyboard?.aprobado),
    integridad: verificarActivos(root).totales,
  };
}

// [FOTO SUBIDA POR EL USUARIO] Luis puede crear sus
// imagenes donde quiera (p. ej. Gemini) y subirlas a la
// tarjeta: esa foto ES la referencia oficial y se respeta
// tal cual, sin regenerarla ni reinterpretarla. Estos
// ayudantes puros fijan la extension valida y el nombre
// unico del archivo dentro del proyecto.
const EXTENSIONES_FOTO = ["png", "jpg", "jpeg", "webp"];

function extensionFotoValida(ext) {
  const e = String(ext || "").toLowerCase().replace(/^\./, "");
  return EXTENSIONES_FOTO.includes(e) ? e : "";
}

function nombreFotoSubida(nombre, ext, marca) {
  const base = String(nombre || "foto")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "foto";
  const e = extensionFotoValida(ext) || "png";
  return `subida-${base}-${marca}.${e}`;
}

// [VIDEO DEL CLIP] El MP4 producido de un clip queda
// anotado en su tarjeta (clip.video): la tarjeta lo
// reproduce y la produccion sabe que clips ya existen.
function guardarVideoClip(root, indice, ruta) {
  const estado = leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  const clip = clips[indice];
  if (!clip) return { ok: false, error: "Ese clip ya no existe en el storyboard." };
  clip.video = String(ruta || "");
  guardarEstado(root, estado);
  return { ok: true, estado };
}

// [HOJA DE PERSONAJE] La hoja (frente, perfil, 3/4 del
// mismo personaje, generada desde su retrato aprobado)
// queda guardada en su tarjeta: es el activo bloqueado
// que viaja como referencia a cada fotograma, como en
// Buzzy y Seedance.
function guardarHoja(root, nombre, ruta) {
  const estado = leerEstado(root);
  const per = (estado.biblia || []).find((x) => x.nombre === nombre);
  if (!per) return { ok: false, error: "Ese personaje ya no existe en la biblia." };
  per.hoja = String(ruta || "");
  guardarEstado(root, estado);
  return { ok: true, estado };
}

module.exports = {
  ARCHIVO_ESTADO,
  leerEstado,
  guardarEstado,
  analizarGuion,
  detectarGuiones,
  usarArchivoComoGuion,
  cargarGuion,
  leerGuion,
  guardarBiblia,
  reiniciarEstudio,
  marcarProyectoCine,
  esProyectoCine,
  guardarRetratos,
  guardarFotogramas,
  guardarVideoClip,
  guardarHoja,
  extensionFotoValida,
  nombreFotoSubida,
  guardarStoryboard,
  aprobarStoryboard,
  guardarAjustes,
  resumen,
  verificarActivos,
  repararReferencias,
  resumenPipeline,
  guardarVerificacion,
  limpiarVerificacion,
  construirPlanClip,
  extraerIntencion,
  extraerGestoClave,
  extraerRegistro,
  extraerTratamiento,
  ajustarClip,
  encabezadoDeToma,
  desglosarFragmento,
  desglosarToma,
  guardarDesgloseToma,
  generarPlanes,
  tomasDelGuion,
  prepararToma,
  prepararGuion,
  cotizarClip,
  registrarAutorizacion,
  verificarCompuerta,
  consumirAutorizacion,
  estadoEnDisco,
  construirGrafo,
  layoutCanvas,
  leerCanvas,
  guardarCanvas,
};
