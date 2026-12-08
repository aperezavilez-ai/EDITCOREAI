"use strict";

/**
 * Biblioteca de videos de EditCoreAI — nivel APP, no de proyecto.
 * [ESTUDIO DE VIDEO, ETAPA 1 — 2026-12-01] Todo video generado
 * (por el agente con generate_video o mañana por el Estudio) se
 * registra aquí: una carpeta única con su índice y una galería
 * HTML reproducible en el área del navegador de la app. La
 * biblioteca no depende de que haya un proyecto abierto; copiar
 * un clip a un proyecto es un paso posterior y deliberado.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const ARCHIVO_INDICE = "biblioteca.json";
const ARCHIVO_GALERIA = "galeria.html";

function resolverDirBiblioteca(explicito = "") {
  if (explicito) return path.resolve(String(explicito));
  if (process.env.EDITCORE_VIDEO_LIBRARY_DIR) return path.resolve(process.env.EDITCORE_VIDEO_LIBRARY_DIR);
  return path.join(os.homedir(), "EditCoreAI", "Videos");
}

function leerIndice(dir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, ARCHIVO_INDICE), "utf8"));
    if (raw && Array.isArray(raw.videos)) return raw;
  } catch { /* índice ausente o dañado: se reconstruye vacío */ }
  return { videos: [] };
}

function guardarIndice(dir, indice) {
  fs.writeFileSync(path.join(dir, ARCHIVO_INDICE), JSON.stringify(indice, null, 2));
}

function escaparHtml(texto) {
  return String(texto || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function generarGaleria(dir) {
  const indice = leerIndice(dir);
  const tarjetas = indice.videos.slice().reverse().map((v) => `
    <article class="card">
      <video controls preload="metadata" src="${escaparHtml(v.archivo)}"></video>
      <p class="prompt">${escaparHtml(v.prompt || "Sin descripcion")}</p>
      <p class="meta">${escaparHtml(v.provider || "")} · ${escaparHtml(v.model || "")}${v.duracionSeg ? ` · ${v.duracionSeg}s` : ""} · ${escaparHtml(String(v.creadoEn || "").slice(0, 10))}</p>
    </article>`).join("\n");
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Biblioteca de videos — EditCoreAI</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; background: #101014; color: #ececf1; }
  header { padding: 20px 24px 4px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { color: #9a9aad; font-size: 13px; margin: 0 0 12px; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; padding: 16px 24px 32px; }
  .card { background: #1a1a21; border: 1px solid #2a2a35; border-radius: 12px; overflow: hidden; }
  .card video { width: 100%; display: block; background: #000; aspect-ratio: 16 / 9; }
  .prompt { margin: 10px 12px 2px; font-size: 14px; }
  .meta { margin: 0 12px 12px; font-size: 12px; color: #9a9aad; }
  .vacio { padding: 24px; color: #9a9aad; }
</style>
</head>
<body>
<header>
  <h1>Biblioteca de videos</h1>
  <p class="sub">${indice.videos.length} video(s) generados con EditCoreAI. Se reproducen aqui mismo; los archivos viven en esta carpeta.</p>
</header>
<main>
${tarjetas || '<p class="vacio">Aun no hay videos. Pide al agente que genere el primero.</p>'}
</main>
</body>
</html>
`;
  fs.writeFileSync(path.join(dir, ARCHIVO_GALERIA), html);
  return path.join(dir, ARCHIVO_GALERIA);
}

function registrarVideo({ dirBiblioteca = "", origenAbsoluto = "", prompt = "", provider = "", model = "", duracionSeg = 0 } = {}) {
  const dir = resolverDirBiblioteca(dirBiblioteca);
  const origen = String(origenAbsoluto || "");
  if (!origen || !fs.existsSync(origen)) {
    throw new Error("registrarVideo: el archivo de origen no existe.");
  }
  fs.mkdirSync(dir, { recursive: true });
  const extension = path.extname(origen).toLowerCase() || ".mp4";
  const sello = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const archivo = `video-${sello}-${crypto.randomBytes(2).toString("hex")}${extension}`;
  fs.copyFileSync(origen, path.join(dir, archivo));
  const entrada = {
    id: `v-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
    archivo,
    prompt: String(prompt || ""),
    provider: String(provider || ""),
    model: String(model || ""),
    duracionSeg: Number(duracionSeg) || 0,
    creadoEn: new Date().toISOString(),
  };
  const indice = leerIndice(dir);
  indice.videos.push(entrada);
  guardarIndice(dir, indice);
  const galeria = generarGaleria(dir);
  return { ...entrada, dirBiblioteca: dir, galeria };
}

function listarVideos(dirBiblioteca = "") {
  const dir = resolverDirBiblioteca(dirBiblioteca);
  return leerIndice(dir).videos;
}

module.exports = {
  resolverDirBiblioteca,
  registrarVideo,
  listarVideos,
  generarGaleria,
  ARCHIVO_GALERIA,
};
