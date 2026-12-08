"use strict";

// [MONTAJE DEL ESTUDIO, 2026-12-02] La pieza que no
// existia en ninguna parte: unir los clips producidos en
// UN solo MP4 (la pelicula) y, en el modo musical, pegar
// la cancion como pista de audio. Lo hace ffmpeg con una
// sola pasada de copiado (los clips de un proyecto nacen
// del mismo motor y comparten codec y resolucion).
//
// El binario se resuelve en este orden: (1) la variable
// EDITCORE_FFMPEG, (2) el binario que viaja con la app en
// runtime/bin/, (3) el paquete ffmpeg-static si esta
// instalado, (4) ffmpeg en el PATH. Si no hay ninguno, la
// herramienta lo declara y no finge un montaje: el usuario
// nunca recibe un "listo" sin archivo.

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const estudio = require("./estudio-video");

function resolverFfmpeg(opciones = {}) {
  const env = opciones.env ?? process.env;
  const plataforma = opciones.plataforma ?? process.platform;
  const nombre = plataforma === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const candidatos = [];
  if (env.EDITCORE_FFMPEG) candidatos.push(String(env.EDITCORE_FFMPEG));
  const binDir = opciones.binDir ?? path.join(__dirname, "bin");
  candidatos.push(path.join(binDir, nombre));
  try {
    const estatico = opciones.estatico ?? require("ffmpeg-static");
    if (estatico) candidatos.push(String(estatico));
  } catch { /* sin paquete: siguen los demas candidatos */ }
  const pathDirs = opciones.pathDirs ?? String(env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) candidatos.push(path.join(dir, nombre));
  for (const c of candidatos) {
    try {
      if (c && fs.existsSync(c)) return c;
    } catch { /* candidato ilegible: siguiente */ }
  }
  return "";
}

// Argumentos puros (la bateria los fija): sin cancion se
// copia todo (video y el audio nativo de Wan); con
// cancion, el video se copia y el audio es la cancion,
// recortada al largo del video.
function argumentosMontaje({ lista, salida, cancion = "" }) {
  const base = ["-y", "-f", "concat", "-safe", "0", "-i", lista];
  if (cancion) {
    return [...base, "-i", cancion, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-shortest", salida];
  }
  return [...base, "-c", "copy", salida];
}

function correrFfmpeg(bin, args) {
  return new Promise((resolve) => {
    let stderr = "";
    const proc = spawn(bin, args, { windowsHide: true });
    proc.stderr.on("data", (d) => { stderr = (stderr + String(d)).slice(-4000); });
    proc.on("error", (err) => resolve({ ok: false, error: String(err?.message || err) }));
    proc.on("close", (code) => resolve(code === 0 ? { ok: true } : { ok: false, error: stderr.trim().split("\n").slice(-3).join(" ").slice(0, 300) || `ffmpeg salio con codigo ${code}` }));
  });
}

function dentroDelProyecto(raiz, ruta) {
  const resuelta = path.resolve(String(ruta || ""));
  return resuelta.startsWith(raiz) ? resuelta : "";
}

async function montarProyecto(root, { cancionRuta = "", nombreSalida = "", tomas = null } = {}) {
  const raiz = path.resolve(String(root || "."));
  const estado = estudio.leerEstado(raiz);
  let clips = (estado.storyboard?.clips || []).filter((c) => c.video);
  // [ALCANCE] El montaje respeta el alcance de produccion:
  // el tramo pedido en la llamada (tomas) o el guardado en
  // los ajustes. Asi "haremos solo la escena 1" tambien
  // entrega solo la escena 1 montada.
  let listaTomas = Array.isArray(tomas) ? tomas.map((t) => Number(t)).filter((t) => Number.isFinite(t) && t > 0) : [];
  if (!listaTomas.length) {
    const al = estado.ajustes?.alcance || {};
    if (al.tipo && al.tipo !== "todo" && Number(al.hasta) >= Number(al.desde) && Number(al.desde) > 0) {
      listaTomas = [];
      for (let t = Number(al.desde); t <= Number(al.hasta); t++) listaTomas.push(t);
    }
  }
  if (listaTomas.length) {
    clips = clips.filter((c) => listaTomas.includes(Number(c.toma) || 0));
    if (!clips.length) {
      return { ok: false, error: `Ningún clip de ese alcance (tomas ${listaTomas.join(", ")}) tiene video todavía: primero se producen los videos de ese tramo.` };
    }
  }
  if (!clips.length) {
    return { ok: false, error: "Todavía no hay clips con video: el montaje une los videos ya producidos del storyboard." };
  }
  const rutas = [];
  for (const clip of clips) {
    const r = dentroDelProyecto(raiz, clip.video);
    if (!r || !fs.existsSync(r)) {
      return { ok: false, error: `Un clip tiene su video fuera del proyecto o ya no existe (${path.basename(String(clip.video || ""))}); montaje detenido.` };
    }
    rutas.push(r);
  }
  let cancion = "";
  if (String(cancionRuta || "").trim()) {
    cancion = dentroDelProyecto(raiz, cancionRuta);
    if (!cancion || !fs.existsSync(cancion)) {
      return { ok: false, error: "La canción no está dentro del proyecto o ya no existe; montaje detenido." };
    }
  }
  const bin = resolverFfmpeg();
  if (!bin) {
    return { ok: false, error: "Falta el motor de montaje (ffmpeg): no vino con la app ni está en el equipo. El montaje no se puede hacer todavía; los clips están a salvo en el proyecto." };
  }
  const dirAssets = path.join(raiz, "public", "assets");
  fs.mkdirSync(dirAssets, { recursive: true });
  const dirTrabajo = path.join(raiz, ".editcore");
  fs.mkdirSync(dirTrabajo, { recursive: true });
  const lista = path.join(dirTrabajo, "montaje-lista.txt");
  const contenido = rutas.map((r) => `file '${r.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n") + "\n";
  fs.writeFileSync(lista, contenido, "utf8");
  const nombre = String(nombreSalida || "pelicula-final").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "pelicula-final";
  const salida = path.join(dirAssets, `${nombre}.mp4`);
  const r = await correrFfmpeg(bin, argumentosMontaje({ lista, salida, cancion }));
  try { fs.rmSync(lista, { force: true }); } catch { /* la lista es temporal */ }
  if (!r.ok) return { ok: false, error: `El montaje falló: ${r.error}` };
  if (!fs.existsSync(salida)) return { ok: false, error: "El montaje terminó sin producir el archivo final." };
  const segundos = clips.reduce((s, c) => s + (Number(c.duracion) || 0), 0);
  const nuevoEstado = estudio.leerEstado(raiz);
  nuevoEstado.montaje = { ruta: salida, creadoEn: new Date().toISOString(), clips: rutas.length, conCancion: Boolean(cancion) };
  estudio.guardarEstado(raiz, nuevoEstado);
  try {
    const { registrarVideo } = require("./video-library");
    registrarVideo({ origenAbsoluto: salida, prompt: "Montaje final de CineditCore", provider: "cineditcore", model: "montaje", duracionSeg: segundos });
  } catch { /* la biblioteca nunca tumba un montaje ya hecho */ }
  return { ok: true, ruta: salida, clips: rutas.length, segundos, conCancion: Boolean(cancion) };
}

module.exports = { resolverFfmpeg, argumentosMontaje, montarProyecto };
