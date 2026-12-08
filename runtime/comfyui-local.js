"use strict";

// Motor de video LOCAL (ComfyUI en la maquina del usuario): $0 por generacion.
// Contrato: fotograma anotado del clip -> video anotado, por la API HTTP de
// ComfyUI (POST /upload/image, POST /prompt, GET /history/<id>, GET /view).
// La plantilla del flujo (nodos) es DATO: vive en runtime/workflows-comfyui/
// y el proyecto puede sobreescribirla en .editcore/workflows/<nombre>.json.
// Los nombres de archivo de modelo NO se adivinan: se descubren de
// /object_info del servidor vivo; si hay ambiguedad, la herramienta se niega
// listando las opciones reales.

const fs = require("node:fs");
const path = require("node:path");

function leerConfigLocal(root) {
  const base = { baseUrl: "http://127.0.0.1:8188", workflow: "wan-i2v-5b" };
  try {
    const crudo = JSON.parse(fs.readFileSync(path.join(root, ".editcore", "video-local.json"), "utf8"));
    if (crudo && typeof crudo === "object") {
      if (typeof crudo.baseUrl === "string" && crudo.baseUrl.trim()) base.baseUrl = crudo.baseUrl.trim().replace(/\/+$/, "");
      if (typeof crudo.workflow === "string" && crudo.workflow.trim()) base.workflow = crudo.workflow.trim();
      if (typeof crudo.resolucion === "string" && crudo.resolucion.trim()) base.resolucion = crudo.resolucion.trim();
      if (crudo.modelos && typeof crudo.modelos === "object") base.modelos = crudo.modelos;
    }
  } catch {}
  return base;
}

function cargarPlantilla(root, nombre) {
  const delProyecto = path.join(root, ".editcore", "workflows", `${nombre}.json`);
  if (fs.existsSync(delProyecto)) return JSON.parse(fs.readFileSync(delProyecto, "utf8"));
  const deLaApp = path.join(__dirname, "workflows-comfyui", `${nombre}.json`);
  if (fs.existsSync(deLaApp)) return JSON.parse(fs.readFileSync(deLaApp, "utf8"));
  throw new Error(`No existe la plantilla de flujo "${nombre}" (ni en .editcore/workflows/ del proyecto ni en la app). Sin plantilla no se inventa un grafo de nodos.`);
}

async function pedirJson(baseUrl, ruta, opciones = {}, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(baseUrl + ruta, { ...opciones, signal: ctrl.signal });
    const texto = await resp.text();
    let json = null;
    try { json = JSON.parse(texto); } catch {}
    if (!resp.ok) throw new Error(`ComfyUI respondio ${resp.status} en ${ruta}: ${String(texto || "").slice(0, 300)}`);
    return json;
  } finally { clearTimeout(t); }
}

// [INDICE POR CLASES, 2026-12-06] El indice COMPLETO de
// /object_info de un ComfyUI con paquetes de nodos pesa cientos
// de KB (medido en vivo: 432 KB sin terminar de bajar en 120 s
// por un tunel lento, ~3.6 KB/s) y esta herramienta solo
// necesita las clases de su plantilla y de los cargadores.
// Pedirlo entero fue la causa raiz del cuelgue que aborto la
// primera generacion 14B en vivo: la cadena previa al encolado
// tardo minutos y la capa de pasos del agente mato la llamada
// a los 2:45, antes de que el trabajo existiera. Ahora se pide
// SOLO /object_info/<clase> de las clases necesarias (cada una
// pesa ~0.6 KB) y el indice desnudo no se pide JAMAS.
const CLASES_CARGADORES = ["UNETLoader", "UnetLoaderGGUF", "CLIPLoader", "CLIPLoaderGGUF", "DualCLIPLoader", "VAELoader"];

async function pedirInfoSelectiva(baseUrl, plantilla) {
  const clases = new Set(CLASES_CARGADORES);
  clases.add(plantilla.clases.difusion);
  clases.add(plantilla.clases.texto);
  for (const nodo of Object.values(plantilla.grafo || {})) if (nodo && nodo.class_type) clases.add(nodo.class_type);
  const info = {};
  for (const clase of clases) {
    if (!clase) continue;
    const parcial = await pedirJson(baseUrl, `/object_info/${encodeURIComponent(clase)}`, {}, 30000).catch(() => null);
    if (parcial && parcial[clase]) info[clase] = parcial[clase];
  }
  return info;
}

// Valores por defecto PROBADOS para entradas obligatorias que
// un intercambio de clase puede dejar faltantes y cuyo spec de
// /object_info no declara default. weight_dtype "default" = el
// tipo nativo del archivo (el UNETLoader del nucleo lo exige
// como entrada obligatoria; UnetLoaderGGUF no lo conoce).
const ENTRADAS_POR_DEFECTO = { UNETLoader: { weight_dtype: "default" } };

// Tras un intercambio de clase (GGUF -> nucleo), la clase nueva
// puede exigir entradas que el nodo de la plantilla no trae.
// Se completa cada entrada obligatoria faltante con (1) el
// default que el propio servidor declara en su spec, o (2) el
// default probado de arriba. Si ninguna via da un valor seguro,
// se niega ANTES de encolar nombrando clase y campo — nunca se
// deja que ComfyUI rechace el grafo en /prompt (probado en
// vivo el 2026-12-06 contra el ComfyUI remoto: 400 por
// weight_dtype faltante en el nodo 1).
function completarEntradasRequeridas(nodo, info) {
  const spec = info && info[nodo.class_type] && info[nodo.class_type].input && info[nodo.class_type].input.required;
  if (!spec) return;
  nodo.inputs = nodo.inputs || {};
  for (const [campo, def] of Object.entries(spec)) {
    if (nodo.inputs[campo] !== undefined) continue;
    const declarado = Array.isArray(def) && def[1] && typeof def[1] === "object" ? def[1].default : undefined;
    if (declarado !== undefined) { nodo.inputs[campo] = declarado; continue; }
    const probado = ENTRADAS_POR_DEFECTO[nodo.class_type] && ENTRADAS_POR_DEFECTO[nodo.class_type][campo];
    if (probado !== undefined) { nodo.inputs[campo] = probado; continue; }
    throw new Error(`Al nodo de clase ${nodo.class_type} le falta la entrada obligatoria "${campo}" y no hay un valor por defecto seguro. Ajusta la plantilla en .editcore/workflows/ o fija el modelo exacto en .editcore/video-local.json (modelos).`);
  }
}

function opcionesDe(info, clase, campo) {
  const nodo = info && info[clase];
  const spec = nodo && nodo.input && nodo.input.required && nodo.input.required[campo];
  return Array.isArray(spec) && Array.isArray(spec[0]) ? spec[0].map(String) : [];
}

// Un cargador puede vivir en dos clases (la GGUF de la
// comunidad o la del nucleo): el codificador umt5 fp8 de la
// maquina de Luis es .safetensors y lo lista CLIPLoader, no
// CLIPLoaderGGUF. Se busca en las candidatas EN ORDEN y se
// devuelve tambien la clase que realmente lo tiene, para
// corregir el grafo antes de encolar.
function resolverLoader(info, candidatas, campo, patrones, fijado, etiqueta) {
  const clases = [...new Set(candidatas)];
  if (fijado) {
    for (const clase of clases) if (opcionesDe(info, clase, campo).includes(fijado)) return { clase, archivo: fijado };
    return { clase: clases[0], archivo: fijado };
  }
  for (const clase of clases) {
    const lista = opcionesDe(info, clase, campo);
    for (const p of patrones) { const hit = lista.find((x) => p.test(x)); if (hit) return { clase, archivo: hit }; }
  }
  const todas = clases.flatMap((c) => opcionesDe(info, c, campo));
  throw new Error(`No se encontro en este ComfyUI un archivo para ${etiqueta}. Disponibles: ${todas.slice(0, 12).join(", ") || "(ninguno)"}. Fija el nombre exacto en .editcore/video-local.json (modelos).`);
}

function patronesDe(lista, defecto) {
  return Array.isArray(lista) && lista.length ? lista.map((s) => new RegExp(s, "i")) : defecto;
}

function descubrirModelos(info, plantilla, fijados = {}) {
  // La plantilla puede declarar sus propios patrones de
  // descubrimiento (plantilla.patrones, expresiones regulares
  // como texto): mandan sobre los de Wan, que son el default.
  // Asi cada motor nuevo es DATO de su plantilla, no codigo.
  const patrones = plantilla.patrones || {};
  const texto = resolverLoader(info, [plantilla.clases.texto, "CLIPLoader"], "clip_name", patronesDe(patrones.texto, [/umt5/i, /t5/i]), fijados.texto, "el codificador de texto");
  const vaeLista = opcionesDe(info, "VAELoader", "vae_name");
  // Plantillas con VARIOS VAE (MiniMax H3: el de video y el de
  // audio son archivos distintos): plantilla.vaes mapea cada
  // marcador del grafo a su patron, y el VAE unico de Wan no
  // se exige en ese modo.
  let vaes = null;
  if (plantilla.vaes && typeof plantilla.vaes === "object") {
    vaes = {};
    for (const [token, patron] of Object.entries(plantilla.vaes)) {
      const fijado = fijados.vaes && fijados.vaes[token];
      const hit = fijado || vaeLista.find((x) => new RegExp(patron, "i").test(x));
      if (!hit) throw new Error(`No se encontro en este ComfyUI el VAE "${token}" (patron ${patron}). Disponibles: ${vaeLista.slice(0, 12).join(", ") || "(ninguno)"}. Fija el nombre exacto en .editcore/video-local.json (modelos.vaes).`);
      vaes[token] = hit;
    }
  }
  // La plantilla puede declarar su VAE exacto (p. ej. el 14B usa el
  // wan_2.1_vae aunque conviva con el wan2.2_vae del 5B): ese patron
  // manda sobre el generico /wan/.
  const patronVae = plantilla.vaePatron ? new RegExp(plantilla.vaePatron, "i") : /wan/i;
  const vae = vaes ? "" : (fijados.vae || vaeLista.find((x) => patronVae.test(x)) || vaeLista.find((x) => /wan/i.test(x)));
  if (!vaes && !vae) throw new Error(`No se encontro en este ComfyUI el VAE de Wan. Disponibles: ${vaeLista.slice(0, 12).join(", ") || "(ninguno)"}.`);
  if (plantilla.doble === true) {
    // Doble experto (Wan 14B): dos archivos de difusion, high y low
    // noise, descubiertos por separado y por nombre.
    const clasesDif = [plantilla.clases.difusion, "UNETLoader"];
    const alto = resolverLoader(info, clasesDif, "unet_name", [/i2v_high_noise_14b/i, /high_noise_14b/i, /high_noise/i], fijados.difusionAlto, "el experto high-noise del Wan 14B");
    const bajo = resolverLoader(info, clasesDif, "unet_name", [/i2v_low_noise_14b/i, /low_noise_14b/i, /low_noise/i], fijados.difusionBajo, "el experto low-noise del Wan 14B");
    if (alto.clase !== bajo.clase) throw new Error(`Los dos expertos del 14B deben cargarse con la misma clase (alto: ${alto.clase}, bajo: ${bajo.clase}).`);
    return { difusion: `${alto.archivo} + ${bajo.archivo}`, difusionAlto: alto.archivo, difusionBajo: bajo.archivo, texto: texto.archivo, vae, claseDifusion: alto.clase, claseTexto: texto.clase };
  }
  const difusion = resolverLoader(info, [plantilla.clases.difusion, "UNETLoader"], "unet_name", patronesDe(patrones.difusion, [/fastwan.*gguf/i, /wan.*5b.*gguf/i, /wan.*gguf/i, /wan.*5b/i, /wan/i]), fijados.difusion, "el modelo de difusion");
  return { difusion: difusion.archivo, texto: texto.archivo, vae, claseDifusion: difusion.clase, claseTexto: texto.clase, ...(vaes ? { vaes } : {}) };
}

function validarClases(plantilla, info, modelos) {
  const clases = new Set(Object.values(plantilla.grafo).map((n) => n.class_type));
  clases.delete(plantilla.clases.difusion); clases.add(modelos.claseDifusion);
  clases.delete(plantilla.clases.texto); clases.add(modelos.claseTexto);
  const faltan = [...clases].filter((c) => !info[c]);
  if (faltan.length) throw new Error(`A este ComfyUI le faltan nodos que la plantilla usa: ${faltan.join(", ")}. Revisa la version de ComfyUI y los paquetes de nodos (ComfyUI-GGUF para los cargadores GGUF) o ajusta la plantilla en .editcore/workflows/.`);
}

function sustituir(valor, mapa) {
  if (typeof valor === "string") {
    // Una cadena que ES un solo marcador con valor numerico
    // conserva el numero (ComfyUI exige numeros en
    // width/height/length/fps/seed, no cadenas).
    const unico = /^\{\{([A-Z_]+)\}\}$/.exec(valor);
    if (unico && typeof mapa[unico[1]] === "number") return mapa[unico[1]];
    let salida = valor;
    for (const [k, v] of Object.entries(mapa)) salida = salida.split(`{{${k}}}`).join(String(v));
    return salida;
  }
  if (Array.isArray(valor)) return valor.map((v) => sustituir(v, mapa));
  if (valor && typeof valor === "object") { const o = {}; for (const [k, v] of Object.entries(valor)) o[k] = sustituir(v, mapa); return o; }
  return valor;
}

async function subirImagen(baseUrl, rutaAbsoluta) {
  const datos = fs.readFileSync(rutaAbsoluta);
  const form = new FormData();
  form.append("image", new Blob([datos]), path.basename(rutaAbsoluta));
  form.append("overwrite", "true");
  const json = await pedirJson(baseUrl, "/upload/image", { method: "POST", body: form }, 120000);
  if (!json || !json.name) throw new Error(`ComfyUI no confirmo la subida de la imagen: ${JSON.stringify(json).slice(0, 200)}`);
  return json.subfolder ? `${json.subfolder}/${json.name}` : json.name;
}

// [ENCOLAR / CONSULTAR, 2026-12-06] La generacion vive en DOS
// funciones cortas, no en una llamada larga: encolar deja el
// trabajo en la cola de ComfyUI y devuelve su prompt_id, y
// consultar mira ESE trabajo por su id (y lo descarga cuando
// termina) sin reenviar nada jamas. La herramienta del estudio
// persiste el prompt_id en el clip, asi que si una llamada del
// agente muere (la capa de pasos aborta llamadas largas, probado
// en vivo el 2026-12-06 con un aborto a los 2:45), la siguiente
// llamada REANUDA el mismo trabajo en vez de empezar de cero.
async function encolarVideoLocal(root, { imagenAbsoluta, imagenesAbsolutas, prompt, negativo, ancho, alto, frames, fps, semilla, bitacora } = {}) {
  const cfg = leerConfigLocal(root);
  const paso = (nombre, detalle = {}) => { if (typeof bitacora === "function") bitacora(nombre, detalle); };
  // 1) Servidor vivo?
  let stats = null;
  try { stats = await pedirJson(cfg.baseUrl, "/system_stats", {}, 8000); }
  catch (e) { throw new Error(`ComfyUI no responde en ${cfg.baseUrl} (${e.message}). Abre tu ComfyUI local y vuelve a intentar; el motor local no gasta creditos.`); }
  paso("servidor", { baseUrl: cfg.baseUrl, dispositivos: (stats && stats.devices || []).map((d) => d.name) });
  // 2) Plantilla + modelos reales del servidor (indice por clases).
  const plantilla = cargarPlantilla(root, cfg.workflow);
  const info = await pedirInfoSelectiva(cfg.baseUrl, plantilla);
  const modelos = descubrirModelos(info, plantilla, cfg.modelos || {});
  validarClases(plantilla, info, modelos);
  // [COMPATIBILIDAD PROBADA EN VIVO, 2026-12-05] ComfyUI
  // rechaza al ejecutar: «Mixing scaled FP8 with GGUF is not
  // supported!» — difusion GGUF + codificador umt5 fp8 scaled
  // es una combinacion imposible. Se detecta ANTES de encolar
  // con la salida exacta: el codificador GGUF hermano.
  if (/\.gguf/i.test(modelos.difusion) && /fp8/i.test(modelos.texto) && /scaled/i.test(modelos.texto)) {
    throw new Error(`Combinacion incompatible en este ComfyUI: difusion GGUF (${modelos.difusion}) con el codificador fp8 scaled (${modelos.texto}) — ComfyUI no los mezcla. Falta el codificador GGUF: descarga umt5-xxl-encoder-Q5_K_M.gguf (repo city96/umt5-xxl-encoder-gguf de Hugging Face, ~4.2 GB) y dejalo en ComfyUI/models/text_encoders/; el motor lo descubre solo al siguiente intento.`);
  }
  paso("modelos", modelos);
  // 3) Subir la imagen (el fotograma) o las imagenes (las
  // referencias de las plantillas tipo MiniMax H3) y encolar.
  const rutasImagenes = Array.isArray(imagenesAbsolutas) && imagenesAbsolutas.length ? imagenesAbsolutas : (imagenAbsoluta ? [imagenAbsoluta] : []);
  if (!rutasImagenes.length) throw new Error("El motor local necesita al menos una imagen para encolar (el fotograma del clip o sus referencias).");
  paso("subida", { bytes: rutasImagenes.reduce((s, r) => s + fs.statSync(r).size, 0), imagenes: rutasImagenes.length });
  const nombresImagenes = [];
  for (const ruta of rutasImagenes) nombresImagenes.push(await subirImagen(cfg.baseUrl, ruta));
  paso("subido", { imagenes: nombresImagenes });
  const mapa = {
    IMAGEN: nombresImagenes[0], PROMPT: prompt || "", NEGATIVO: negativo || "low quality, blurry, distorted",
    MODELO_DIFUSION: modelos.difusion, MODELO_DIFUSION_ALTO: modelos.difusionAlto || "", MODELO_DIFUSION_BAJO: modelos.difusionBajo || "", MODELO_TEXTO: modelos.texto, MODELO_VAE: modelos.vae,
    ANCHO: ancho, ALTO: alto, FRAMES: frames, FPS: fps, SEMILLA: semilla,
    PREFIJO: `cineditcore-${Date.now()}`,
    ...(modelos.vaes || {}),
  };
  nombresImagenes.forEach((nombre, i) => { mapa[`IMAGEN_${i + 1}`] = nombre; });
  const grafo = sustituir(JSON.parse(JSON.stringify(plantilla.grafo)), mapa);
  // La clase real de cada cargador manda sobre la plantilla;
  // al intercambiarla se completan sus entradas obligatorias.
  for (const nodo of Object.values(grafo)) {
    if (nodo.class_type === plantilla.clases.difusion) nodo.class_type = modelos.claseDifusion;
    else if (nodo.class_type === plantilla.clases.texto) nodo.class_type = modelos.claseTexto;
    else continue;
    completarEntradasRequeridas(nodo, info);
  }
  // [RECORTE DE HUECOS DE REFERENCIA] Las plantillas de
  // referencias traen los huecos autogrow (ref_images.
  // ref_image_N) precableados con su nodo LoadImage; los que
  // exceden las imagenes realmente subidas se retiran del
  // grafo CON su nodo, porque ComfyUI exige que todo hueco
  // conectado exista y ninguna referencia fantasma puede
  // viajar al servidor.
  for (const nodo of Object.values(grafo)) {
    if (!nodo.inputs) continue;
    for (const clave of Object.keys(nodo.inputs)) {
      const m = /^ref_images\.ref_image_(\d+)$/.exec(clave);
      if (m && Number(m[1]) >= rutasImagenes.length) {
        const destino = nodo.inputs[clave];
        delete nodo.inputs[clave];
        if (Array.isArray(destino)) delete grafo[String(destino[0])];
      }
    }
  }
  const encolado = await pedirJson(cfg.baseUrl, "/prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: grafo }) }, 60000);
  if (!encolado || !encolado.prompt_id) throw new Error(`ComfyUI no acepto el flujo: ${JSON.stringify(encolado).slice(0, 300)}`);
  paso("encolado", { prompt_id: encolado.prompt_id });
  return { promptId: encolado.prompt_id, modelos, workflow: cfg.workflow };
}

// Consulta UN trabajo ya encolado por su prompt_id. Nunca
// encola nada: si el trabajo sigue corriendo devuelve
// "en-curso"; si el servidor lo marco error, el error real;
// si termino, descarga el .mp4 y devuelve sus bytes. Llamarla
// dos veces es seguro: la descarga se puede repetir, el
// trabajo no se duplica.
async function consultarVideoLocal(root, promptId, { bitacora } = {}) {
  const cfg = leerConfigLocal(root);
  const paso = (nombre, detalle = {}) => { if (typeof bitacora === "function") bitacora(nombre, detalle); };
  const hist = await pedirJson(cfg.baseUrl, `/history/${promptId}`, {}, 30000).catch(() => null);
  const entrada = hist && hist[promptId];
  if (!entrada) {
    // Sin historial todavia: el trabajo puede estar en la cola
    // o ejecutandose (ComfyUI solo escribe el historial al
    // terminar). Si tampoco esta en la cola, el trabajo se
    // perdio (el servidor se reinicio) y se declara "perdido"
    // para que el llamador no lo espere para siempre.
    const cola = await pedirJson(cfg.baseUrl, "/queue", {}, 15000).catch(() => null);
    if (cola) {
      const enCola = [...(cola.queue_running || []), ...(cola.queue_pending || [])].some((item) => Array.isArray(item) && item[1] === promptId);
      if (!enCola) return { estado: "perdido", promptId };
    }
    return { estado: "en-curso", promptId };
  }
  const estadoTrabajo = entrada.status || {};
  if (estadoTrabajo.status_str === "error") {
    const mensajes = (estadoTrabajo.messages || []).map((m) => (Array.isArray(m) ? m[1] && (m[1].exception_message || m[1].node_type) : "")).filter(Boolean).join(" | ");
    return { estado: "error", promptId, error: `ComfyUI marco el trabajo como error: ${mensajes || "sin detalle"}` };
  }
  if (!estadoTrabajo.completed) return { estado: "en-curso", promptId };
  const salida = entrada.outputs || {};
  let archivo = null;
  for (const nodo of Object.values(salida)) {
    for (const clave of ["videos", "images", "gifs"]) {
      for (const item of (nodo && nodo[clave]) || []) {
        if (item && item.filename && /\.mp4$/i.test(item.filename)) { archivo = item; break; }
      }
      if (archivo) break;
    }
    if (archivo) break;
  }
  if (!archivo) return { estado: "error", promptId, error: `ComfyUI termino pero su historial no trae ningun .mp4: ${JSON.stringify(salida).slice(0, 300)}` };
  const params = new URLSearchParams({ filename: archivo.filename, subfolder: archivo.subfolder || "", type: archivo.type || "output" });
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5 * 60 * 1000);
  let bytes;
  try {
    const resp = await fetch(`${cfg.baseUrl}/view?${params.toString()}`, { signal: ctrl.signal });
    if (!resp.ok) throw new Error(`la descarga del video respondio ${resp.status}`);
    bytes = Buffer.from(await resp.arrayBuffer());
  } finally { clearTimeout(t); }
  paso("descarga", { bytes: bytes.length });
  return { estado: "listo", promptId, bytes };
}

// La forma compuesta de siempre (encolar + consultar hasta
// terminar, tope 60 min), para quien la necesite de una pieza.
// La herramienta del estudio ya NO la usa: llama a encolar y
// consultar por separado para que ninguna llamada suya quede
// larga a merced del aborto por paso del agente.
async function generarVideoLocal(root, opciones = {}) {
  const { promptId, modelos, workflow } = await encolarVideoLocal(root, opciones);
  const limite = Date.now() + 60 * 60 * 1000;
  for (;;) {
    const r = await consultarVideoLocal(root, promptId, { bitacora: opciones.bitacora });
    if (r.estado === "listo") return { bytes: r.bytes, promptId, modelos, workflow };
    if (r.estado === "error") throw new Error(r.error);
    if (r.estado === "perdido") throw new Error(`El trabajo ${promptId} ya no esta en este ComfyUI (ni en su cola ni en su historial): el servidor se reinicio despues de encolarlo. Nada se reenvio.`);
    if (Date.now() > limite) throw new Error("ComfyUI no termino el trabajo en 60 minutos; el trabajo sigue en su cola y NO se reenvio. Revisa la ventana de ComfyUI.");
    await new Promise((res) => setTimeout(res, 5000));
  }
}

module.exports = { generarVideoLocal, encolarVideoLocal, consultarVideoLocal, leerConfigLocal, cargarPlantilla };
