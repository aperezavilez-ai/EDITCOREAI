"use strict";

// ============================================================
// FASE 2, PASO 2 — PRIMER ARRANQUE DE UN EXTRAÑO (v5.4.6)
// Alguien instala EditCoreAI desde la Microsoft Store sin
// ninguna cuenta ni dato previo: la app le deja un proyecto de
// ejemplo en SU carpeta de proyectos y una guía que avanza solo
// cuando cada paso ocurre de verdad (sesión detectada,
// proyecto abierto, cambio comprobado en disco). Este módulo
// es la parte de disco y de estado: la marca vive en userData
// (onboarding.json) y el ejemplo se copia UNA vez desde la
// copia empaquetada; jamás se trabaja sobre la empaquetada.
// Sin marca = primer arranque. Marca «completado» u «omitido»
// = la guía no vuelve a salir nunca.
// ============================================================

const fs = require("node:fs");
const path = require("node:path");

const MARCA_ARCHIVO = "onboarding.json";
const CARPETA_EJEMPLO = "Ejemplo-Panaderia-La-Espiga";
const PASOS = ["cuenta", "ejemplo", "tarea"];

// La tarea del recorrido: un cambio completo, visible y
// comprobable en disco sobre la landing del ejemplo.
const TAREA = {
  titularOriginal: "El pan de cada día, recién hecho",
  titularNuevo: "Horneamos sonrisas desde temprano",
  colorOriginal: "#b5651d",
  colorNuevo: "#1d7a4f",
  prompt:
    "Estoy en el proyecto de ejemplo que trajiste con la app. " +
    "Cambia el titular principal de la landing (el h1 de index.html) por «Horneamos sonrisas desde temprano» " +
    "y el color principal (la variable --color-principal de estilos.css) por #1d7a4f. " +
    "Cuando termines, avísame para ver la vista previa.",
};

function rutaMarca(userDataDir) {
  return path.join(String(userDataDir || ""), MARCA_ARCHIVO);
}

function leerMarca(userDataDir) {
  try {
    const datos = JSON.parse(fs.readFileSync(rutaMarca(userDataDir), "utf8"));
    if (!datos || typeof datos !== "object") return null;
    if (!["en_curso", "completado", "omitido"].includes(datos.estado)) return null;
    return datos;
  } catch {
    return null;
  }
}

function escribirMarca(userDataDir, marca) {
  const dir = String(userDataDir || "");
  fs.mkdirSync(dir, { recursive: true });
  const salida = { ...marca, actualizadoEn: new Date().toISOString() };
  fs.writeFileSync(rutaMarca(dir), JSON.stringify(salida, null, 2), "utf8");
  return salida;
}

function esPrimerArranque(userDataDir) {
  return leerMarca(userDataDir) === null;
}

function pasoActualDe(marca) {
  if (!marca) return "cuenta";
  if (marca.estado !== "en_curso") return null;
  for (const paso of PASOS) {
    if (!marca.pasos?.[paso]) return paso;
  }
  return "cierre";
}

function estadoGuia(userDataDir) {
  const marca = leerMarca(userDataDir);
  if (!marca) {
    return {
      primerArranque: true,
      estado: "no_iniciado",
      pasos: { cuenta: false, ejemplo: false, tarea: false },
      pasoActual: "cuenta",
      ejemploRuta: null,
      carpetaProyectos: null,
    };
  }
  return {
    primerArranque: false,
    estado: marca.estado,
    pasos: {
      cuenta: Boolean(marca.pasos?.cuenta),
      ejemplo: Boolean(marca.pasos?.ejemplo),
      tarea: Boolean(marca.pasos?.tarea),
    },
    pasoActual: pasoActualDe(marca),
    ejemploRuta: marca.ejemploRuta || null,
    carpetaProyectos: marca.carpetaProyectos || null,
  };
}

// Carpeta de proyectos de quien instala: Documentos\EditCoreAI\
// Proyectos. Nada de rutas de ninguna máquina concreta.
function carpetaProyectosPorDefecto(documentsDir) {
  return path.join(String(documentsDir || ""), "EditCoreAI", "Proyectos");
}

function roadmapEjemplo(ahora = new Date().toISOString()) {
  return {
    version: "1.0",
    project: {
      name: "Ejemplo — Panadería La Espiga Dorada",
      description:
        "Proyecto de ejemplo de EditCoreAI: landing sencilla de una panadería ficticia, sin dependencias, para el primer recorrido de quien instala la app.",
      stack: ["HTML", "CSS", "JavaScript"],
      status: "planning",
      provisioning: "independent",
      createdAt: ahora,
      lastModified: ahora,
    },
    connections: {
      github: { repo: null, branch: "main", remoteUrl: null, hasLocalGit: false, lastPush: null },
      vercel: { projectId: null, projectName: null, liveUrl: null, linked: false, lastDeploy: null },
      supabase: { url: null, projectRef: null, hasMigrations: false, lastMigration: null },
      server: { host: null, path: null, linked: false },
    },
    deployment: {
      pipeline: "vercel",
      lastDeploy: { timestamp: null, type: null, status: null, url: null },
    },
    history: [
      {
        date: ahora,
        action: "created",
        details: "Proyecto de ejemplo creado en el primer arranque de EditCoreAI. Negocio ficticio; sin conexiones.",
        by: "editcore",
      },
    ],
    issues: [],
    editcore: {
      lastScanned: ahora,
      analysis: { frameworks: [], languages: ["HTML", "CSS", "JavaScript"], packageManager: "", entryPoints: ["index.html"] },
    },
  };
}

// La copia empaquetada trae su roadmap; si el empaquetado lo
// hubiera perdido por el camino, se regenera en el formato de
// la casa en vez de dejar el proyecto sin ficha.
function asegurarRoadmapEjemplo(destino) {
  const ruta = path.join(destino, ".editcore", "roadmap.json");
  try {
    const actual = JSON.parse(fs.readFileSync(ruta, "utf8"));
    if (actual && actual.project && actual.connections) return { ok: true, regenerado: false };
  } catch { /* falta o es inválido: se regenera abajo */ }
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, JSON.stringify(roadmapEjemplo(), null, 2), "utf8");
  return { ok: true, regenerado: true };
}

function copiarArbol(origen, destino) {
  const copiados = [];
  fs.mkdirSync(destino, { recursive: true });
  for (const entrada of fs.readdirSync(origen, { withFileTypes: true })) {
    const desde = path.join(origen, entrada.name);
    const hacia = path.join(destino, entrada.name);
    if (entrada.isDirectory()) {
      copiados.push(...copiarArbol(desde, hacia));
    } else if (entrada.isFile()) {
      fs.copyFileSync(desde, hacia);
      copiados.push(hacia);
    }
  }
  return copiados;
}

// Prepara el primer arranque: copia el ejemplo a la carpeta de
// proyectos del usuario (si ya existe su copia, se respeta: es
// suya) y deja la marca en «en_curso». Idempotente: con marca
// previa no copia ni pisa nada.
function prepararPrimerArranque({ userDataDir, origenEjemplo, documentsDir, carpetaProyectos } = {}) {
  const previa = leerMarca(userDataDir);
  if (previa) return { ...estadoGuia(userDataDir), yaPreparado: true };

  const carpeta = carpetaProyectos
    ? path.resolve(String(carpetaProyectos))
    : carpetaProyectosPorDefecto(documentsDir);
  const destino = path.join(carpeta, CARPETA_EJEMPLO);
  let copiado = false;
  if (!fs.existsSync(destino)) {
    copiarArbol(path.resolve(String(origenEjemplo || "")), destino);
    copiado = true;
  }
  asegurarRoadmapEjemplo(destino);

  const ahora = new Date().toISOString();
  escribirMarca(userDataDir, {
    version: 1,
    estado: "en_curso",
    pasos: { cuenta: false, ejemplo: false, tarea: false },
    ejemploRuta: destino,
    carpetaProyectos: carpeta,
    creadoEn: ahora,
  });
  return { ...estadoGuia(userDataDir), copiado };
}

// La tarea solo se da por hecha si el cambio está en disco:
// el titular nuevo en index.html y el color nuevo en
// estilos.css de la COPIA del usuario.
function verificarTarea(ejemploRuta) {
  const salida = { titularNuevo: false, colorNuevo: false, aplicada: false };
  if (!ejemploRuta) return salida;
  try {
    const html = fs.readFileSync(path.join(ejemploRuta, "index.html"), "utf8");
    salida.titularNuevo = html.includes(TAREA.titularNuevo);
  } catch { /* sin index.html no hay tarea posible */ }
  try {
    const css = fs.readFileSync(path.join(ejemploRuta, "estilos.css"), "utf8");
    salida.colorNuevo = css.toLowerCase().includes(TAREA.colorNuevo);
  } catch { /* sin estilos.css no hay tarea posible */ }
  salida.aplicada = salida.titularNuevo && salida.colorNuevo;
  return salida;
}

// Marca un paso como hecho. El paso «tarea» se verifica AQUÍ
// contra el disco; los demás llegan ya verificados por quien
// llama (la sesión real en main, el proyecto activo en la
// vista). Un paso que no se verifica no avanza, jamás.
function marcarPaso(userDataDir, paso) {
  const marca = leerMarca(userDataDir);
  if (!marca || marca.estado !== "en_curso") return { ok: false, motivo: "sin_guia_en_curso" };
  if (!PASOS.includes(paso)) return { ok: false, motivo: "paso_desconocido" };
  if (paso === "tarea" && !verificarTarea(marca.ejemploRuta).aplicada) {
    return { ok: false, motivo: "tarea_sin_comprobar_en_disco" };
  }
  const pasos = { ...(marca.pasos || {}), [paso]: true };
  escribirMarca(userDataDir, { ...marca, pasos });
  return { ok: true, ...estadoGuia(userDataDir) };
}

function completarGuia(userDataDir) {
  const marca = leerMarca(userDataDir);
  if (!marca) return { ok: false, motivo: "sin_marca" };
  escribirMarca(userDataDir, { ...marca, estado: "completado" });
  return { ok: true, ...estadoGuia(userDataDir) };
}

function omitirGuia(userDataDir) {
  const marca = leerMarca(userDataDir);
  if (!marca) return { ok: false, motivo: "sin_marca" };
  if (marca.estado !== "en_curso") return { ok: true, ...estadoGuia(userDataDir) };
  escribirMarca(userDataDir, { ...marca, estado: "omitido" });
  return { ok: true, ...estadoGuia(userDataDir) };
}

// Decisión pura del paso «cuenta»: hay sesión solo si el objeto
// de sesión real dice que está autenticado. Se separa para
// poder probarla con estados simulados sin ejercer un login.
function sesionVerificada(sesion) {
  return Boolean(sesion && sesion.isAuthenticated === true && sesion.user);
}

module.exports = {
  MARCA_ARCHIVO,
  CARPETA_EJEMPLO,
  PASOS,
  TAREA,
  rutaMarca,
  leerMarca,
  esPrimerArranque,
  estadoGuia,
  pasoActualDe,
  carpetaProyectosPorDefecto,
  roadmapEjemplo,
  asegurarRoadmapEjemplo,
  copiarArbol,
  prepararPrimerArranque,
  verificarTarea,
  marcarPaso,
  completarGuia,
  omitirGuia,
  sesionVerificada,
};
