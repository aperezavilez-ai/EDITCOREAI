"use strict";

// [PUENTE DEL ESTUDIO PARA EL AGENTE, 2026-12-02] Las
// operaciones de CineditCore vivian solo detras de los
// botones del panel (IPC): el agente no podia llamarlas y
// por eso la creacion no podia correr desde el chat. Este
// puente registra las funciones YA PROBADAS de
// runtime/estudio-video.js como herramientas del agente,
// con la misma forma que registerMultimodalAssetTools
// (image-gen.js): leer es libre, escribir exige canWrite y
// cada escritura devuelve el resumen corto del estado, no
// el estado entero, para cuidar el contexto del agente.
//
// La foto que el usuario pone en el chat aterriza igual
// que la del panel: se copia a public/assets con nombre
// unico (nombreFotoSubida) y se anota como referencia
// oficial del personaje o la locacion (guardarRetratos).
// El puente valida que el nombre exista en la biblia antes
// de copiar: guardarRetratos ignora en silencio los
// nombres desconocidos y el agente creeria que la foto
// quedo amarrada cuando no fue asi.

const fs = require("node:fs");
const path = require("node:path");
const estudio = require("./estudio-video");

function resumenCorto(root) {
  const estado = estudio.leerEstado(root);
  const r = estudio.resumen(root);
  const clips = estado.storyboard?.clips || [];
  const corto = {
    esCine: r.esCine,
    paso: estado.paso,
    guion: estado.guion
      ? {
          nombreOriginal: estado.guion.nombreOriginal || estado.guion.archivo || "",
          archivo: estado.guion.archivo || "",
          analisis: estado.guion.analisis || null,
        }
      : null,
    personajes: {
      total: (estado.biblia || []).length,
      conRetrato: (estado.biblia || []).filter((p) => p.retrato).length,
      conHoja: (estado.biblia || []).filter((p) => p.hoja).length,
    },
    locaciones: {
      total: (estado.locaciones || []).length,
      conReferencia: (estado.locaciones || []).filter((l) => l.referencia).length,
    },
    storyboard: {
      clips: clips.length,
      segundos: clips.reduce((s, c) => s + (Number(c.duracion) || 0), 0),
      aprobado: Boolean(estado.storyboard?.aprobado),
      conFotograma: clips.filter((c) => c.fotograma).length,
      conVideo: clips.filter((c) => c.video).length,
    },
    ajustes: estado.ajustes,
    costoEstimado: r.costoEstimado,
    pipeline: estudio.resumenPipeline(root),
  };
  if (!estado.guion) {
    corto.candidatosGuion = (estudio.detectarGuiones(root).candidatos || []).map((c) => c.archivo);
  }
  return corto;
}

function fallo(err) {
  return { ok: false, error: String(err?.message || err).slice(0, 300) };
}

// [RESOLUCION DE NOMBRES] El director dice «Javier» y la biblia
// registra «Javier niño»: el emparejamiento exacto tropezaba
// (lo comento el propio agente en el juicio del 2026-12-02).
// Regla: exacto manda; si no hay exacto, UNA sola variante por
// tokens («javier» dentro de «javier niño») resuelve y se
// DECLARA; si hay varias, se niega listando las candidatas.
// Gemelo de resolverPersonaje para locaciones (2026-12-05):
// exacto manda; variante unica por tokens resuelve;
// ambiguo o ausente se niega. Ignora los prefijos de
// encabezado de guion (EXT./INT.) al tokenizar.
function resolverLocacion(estado, nombre) {
  const lista = estado.locaciones || [];
  const exacto = lista.find((x) => x.nombre === nombre);
  if (exacto) return { locacion: exacto };
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(ext|int)\b/g, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const buscados = norm(nombre);
  if (!buscados.length) return { error: `La locacion «${nombre}» no esta en la biblia de locaciones.` };
  const candidatas = lista.filter((x) => {
    const tokens = new Set(norm(x.nombre));
    return buscados.every((t) => tokens.has(t));
  });
  if (candidatas.length === 1) return { locacion: candidatas[0] };
  if (candidatas.length > 1) return { error: `La locacion «${nombre}» es ambigua entre: ${candidatas.map((x) => x.nombre).join(", ")}.` };
  return { error: `La locacion «${nombre}» no esta en la biblia de locaciones.` };
}

function resolverPersonaje(estado, nombre) {
  const biblia = estado.biblia || [];
  const exacto = biblia.find((x) => x.nombre === nombre);
  if (exacto) return { personaje: exacto };
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
  const buscados = norm(nombre);
  if (!buscados.length) return { error: `El personaje «${nombre}» no esta en la biblia.` };
  const candidatas = biblia.filter((x) => {
    const tokens = new Set(norm(x.nombre));
    return buscados.every((t) => tokens.has(t));
  });
  if (candidatas.length === 1) return { personaje: candidatas[0], resueltoComo: candidatas[0].nombre };
  if (candidatas.length > 1) {
    return { error: `«${nombre}» es ambiguo en la biblia: ${candidatas.map((c) => `«${c.nombre}»`).join(", ")}. Di el nombre completo.` };
  }
  return { error: `El personaje «${nombre}» no esta en la biblia: no se compone con nombres inventados.` };
}


// [FASE 4] La composicion vive como funcion nombrada (el
// mismo patron del pase): el ejecutor de escena la llama
// en codigo, sin pasar por el chat.
async function ejecutarComponerFotograma(root, toolInput = {}) {
      try {
        const indice = Number(toolInput.indice);
        const estado = estudio.leerEstado(root);
        const clips = estado.storyboard?.clips || [];
        const clip = clips[indice];
        if (!clip) return { ok: false, error: `No existe el clip ${toolInput.indice} (hay ${clips.length}).` };
        // [GUARDA ANTI-RECOMPOSICION, 2026-12-06] Un clip que
        // YA tiene fotograma en el disco no se recompone por
        // accidente ni por un director que no leyo el estado:
        // recomponer gasta la llamada pagada y pisa el
        // fotograma vigente (en vivo el director ofrecio
        // re-encadenar la composicion de un fotograma ya
        // aprobado porque afirmo que no existia). Rehacerlo
        // exige la intencion explicita en la llamada
        // (rehacer: true), que solo nace de una orden del
        // usuario de reemplazar ese fotograma.
        const fotoPrevia = String(clip.fotograma || "").trim();
        if (fotoPrevia && toolInput.rehacer !== true) {
          const absPrevia = path.isAbsolute(fotoPrevia) ? fotoPrevia : path.join(root, fotoPrevia);
          if (fs.existsSync(absPrevia)) {
            return { ok: false, error: `El clip ${indice + 1} YA tiene fotograma en el disco («${fotoPrevia}») y componerlo de nuevo gastaria la llamada y lo pisaria. Si el usuario ordeno reemplazarlo, repite la llamada con rehacer: true; si no, usa el fotograma existente. No se gasto nada.` };
          }
        }
        const accion = String(toolInput.accion || "").trim();
        if (!accion) return { ok: false, error: "Falta la accion de la escena: sin accion no hay fotograma que componer." };

        const referencias = [];
        const procedencia = [];
        const personajes = [];
        for (const nombre of Array.isArray(toolInput.personajes) ? toolInput.personajes : []) {
          const res = resolverPersonaje(estado, nombre);
          if (!res.personaje) return { ok: false, error: res.error };
          const p = res.personaje;
          const ruta = String(p.hoja || p.retrato || "").trim();
          if (!ruta) return { ok: false, error: `El personaje «${p.nombre}» no tiene hoja ni retrato registrado: sin su foto no hay identidad que componer.` };
          referencias.push(ruta);
          procedencia.push(path.basename(ruta));
          personajes.push(p);
        }
        let loc = null;
        const nombreLoc = String(toolInput.locacion || "").trim();
        if (nombreLoc) {
          // [RESOLVER DE LOCACION, 2026-12-05] El gemelo
          // que le faltaba a resolverPersonaje: el
          // director paso el encabezado de la toma («EXT.
          // Calle casa Javier») como nombre y componer se
          // nego pese a que la locacion SI existe con otro
          // nombre de forma. Exacto manda; variante unica
          // por tokens resuelve y se declara; ambiguo o
          // ausente se niega antes de gastar.
          loc = resolverLocacion(estado, nombreLoc).locacion || null;
          if (!loc) return { ok: false, error: `La locacion «${nombreLoc}» no esta en la biblia de locaciones.` };
          if (loc.nombre !== nombreLoc) procedencia.push(`locacion-resuelta:${loc.nombre}`);
          if (!String(loc.referencia || "").trim()) return { ok: false, error: `La locacion «${nombreLoc}» no tiene placa registrada: sin placa no hay lugar donde meter a los personajes.` };
          referencias.push(loc.referencia);
          procedencia.push(path.basename(loc.referencia));
        }
        // [INTEGRIDAD ANTES DE GASTAR] Cada referencia se verifica
        // contra el disco: componer con una referencia podrida
        // quema la llamada pagada en un fallo (ya paso: 10 fallos
        // seguidos por una placa inexistente).
        for (const ruta of referencias) {
          const abs = path.isAbsolute(ruta) ? ruta : path.join(root, ruta);
          if (!fs.existsSync(abs)) {
            return { ok: false, error: `La referencia «${ruta}» no esta en el disco: corre estudio_verificar_activos y estudio_reparar_referencias antes de componer. No se gasto nada.` };
          }
        }

        const ajustes = estado.ajustes || {};
        // [RECETA DE BUZZY, 2026-12-05] La composicion se
        // arma con la estructura que Buzzy dicto despues de
        // los fotogramas posados y el collage de la escena
        // 1: Resultado -> Instante y accion -> Identidad
        // por referencia (<<<image_N>>>: el retrato aporta
        // identidad, NO pose ni fondo) -> Locacion ->
        // Composicion y exclusiones (quien NO aparece,
        // nombrado; una sola escena integrada). La regla
        // vieja «faces the camera» se retira: obligaba a
        // posar para la camara, el defecto juzgado; se
        // conserva solo su intencion (rostro reconocible,
        // nunca de espaldas).
        const partes = [];
        partes.push(ajustes.estilo === "caricatura"
          ? "Animated film still, high-quality animation, expressive characters"
          : "Photorealistic cinematic film still, natural light, real actors on a real location");
        partes.push("Resultado: un unico fotograma cinematografico, un instante concreto de la escena, no toda la accion del plano");
        if (String(toolInput.camara || "").trim()) partes.push(`Camera: ${String(toolInput.camara).trim()}`);
        partes.push(`Instante y accion: ${accion}`);
        if (String(ajustes.casting || "").trim()) partes.push(String(ajustes.casting).trim());
        personajes.forEach((p, i) => {
          partes.push(`Identidad: <<<image_${i + 1}>>> es el retrato de ${p.nombre}. Usar su rostro y apariencia como referencia de identidad; no copiar la pose ni el fondo del retrato`);
          if (String(p.bloque || "").trim()) partes.push(`${p.nombre}: ${String(p.bloque).trim()}`);
        });
        if (loc) {
          partes.push(`Locacion: <<<image_${personajes.length + 1}>>> es la referencia de la locacion pedida: mantener su arquitectura y disposicion espacial`);
          if (String(loc.bloque || "").trim()) partes.push(`Location: ${String(loc.bloque).trim()}`);
        }
        const presentes = personajes.map((p) => p.nombre);
        const ausentes = (estado.biblia || []).map((x) => x.nombre).filter((n) => !presentes.includes(n));
        if (presentes.length) partes.push(`Composicion: en este fotograma solo aparece: ${presentes.join(", ")}. Los personajes actuan dentro de la escena, con la mirada puesta en la accion, nunca posando para la camara; rostros reconocibles de tres cuartos o de perfil, nunca de espaldas`);
        if (ausentes.length) partes.push(`No incluir a: ${ausentes.join(", ")}, ni extras ni otras personas`);
        partes.push("Una escena integrada y continua: no collage, no paneles, no cuadricula, no retrato de estudio, no pose para camara, no texto");
        const prompt = partes.join(". ");

        // [FASE 3 — COMPUERTA] El gasto empieza aqui: sin
        // autorizacion vigente para este clip y paso, la
        // composicion se niega con la cotizacion a la vista.
        const compuertaFoto = estudio.verificarCompuerta(root, { indice, paso: "fotograma" });
        if (!compuertaFoto.permitido) return { ok: false, error: compuertaFoto.error, cotizacion: compuertaFoto.cotizacion };

        // [MOTOR DE COMPOSICION, 2026-12-05] Default:
        // Kontext multi (generateImage). Con motor
        // «nano-banana», la composicion sale por
        // google/nano-banana-2.1/edit — la familia del
        // unico fotograma aprobado de la produccion.
        const { generateImage, componerViaNanoBanana } = require("./image-gen");
        const motorComposicion = String(toolInput.motor || "").trim().toLowerCase() === "nano-banana" ? "nano-banana" : "kontext";
        const r = motorComposicion === "nano-banana"
          ? await componerViaNanoBanana(root, { prompt, rutas: referencias, filename: `fotograma-clip-${indice + 1}` })
          : await generateImage(root, {
            prompt,
            referenciasRutas: referencias,
            aspectRatio: String(ajustes.formato || "9:16"),
            filename: `fotograma-clip-${indice + 1}`,
          });
        if (!r.ok) {
          estudio.guardarFotogramas(root, {}, {}, { [indice]: String(r.message || "La generacion fallo.").slice(0, 300) });
          return { ok: false, error: r.message || "La generacion del fotograma fallo.", ...resumenCorto(root) };
        }
        const ref = `v2|${procedencia.join("|")}`;
        estudio.guardarFotogramas(root, { [indice]: r.path }, { [indice]: ref }, {});
        // [PASE AUTOMATICO, 2026-12-03] Regla de Luis: la IA
        // toma SI O SI la referencia de la biblia — el
        // fotograma compuesto sale con la identidad ya
        // impuesta, sin botones ni pasos del usuario. El
        // pase corre aqui, como paso final de componer,
        // sobre el primer personaje declarado que tenga
        // foto; su resultado (o su error) se declara en la
        // salida, nunca se traga en silencio.
        let pase = null;
        const conCara = personajes.find((p) => String(p.hoja || p.retrato || "").trim());
        if (conCara) {
          pase = await ejecutarPaseIdentidad(root, { indice, personaje: conCara.nombre }, { desdeComponer: true });
        }
        const salida = {
          ok: true,
          fotograma: pase?.ok ? pase.fotograma : r.path,
          referenciasUsadas: referencias,
          promptUsado: prompt,
          ...resumenCorto(root),
        };
        if (pase?.ok) {
          salida.paseIdentidad = { aplicado: true, personaje: pase.personaje, modelo: pase.modelo };
        } else if (conCara) {
          salida.paseIdentidad = { aplicado: false, error: pase?.error || "sin detalle" };
          salida.advertencia = `El fotograma se compuso pero el PASE DE IDENTIDAD no se aplico: ${pase?.error || "sin detalle"}. La identidad NO esta impuesta en este fotograma.`;
        }
        if (referencias.length && r.conReferencia === false) {
          salida.advertencia = `${salida.advertencia ? `${salida.advertencia} ` : ""}El motor devolvio la imagen SIN componer con las referencias: la identidad no esta garantizada. Verificala con lupa antes de registrar su verificacion.`;
        }
        return salida;
      } catch (err) {
        return fallo(err);
      }
}

// [FASE 4 — EL EJECUTOR DE ESCENA, 2026-12-05] Segun el
// metodo declarado por Buzzy: los planos de una escena se
// generan UNO POR UNO Y EN ORDEN (cada uno nace del
// anterior); al primer fallo o a la primera compuerta sin
// autorizacion, el ejecutor se DETIENE, conserva lo hecho y
// reporta donde y por que — jamas reintenta solo, jamas
// salta a un plano que depende del fallido y jamas presenta
// una escena incompleta como completa. El avance vive en
// clip.ejecucion (el paso en curso), que el canvas muestra
// dentro del nodo. La accion del fotograma es la del plan
// (la descripcion del storyboard); el director siempre puede
// componer un clip a mano con una accion trabajada.
function marcarEjecucion(root, indice, paso, fase) {
  const estado = estudio.leerEstado(root);
  const clip = (estado.storyboard?.clips || [])[indice];
  if (!clip) return;
  if (paso) clip.ejecucion = { paso, fase: fase || "", en: new Date().toISOString() };
  else delete clip.ejecucion;
  estudio.guardarEstado(root, estado);
}

async function ejecutarEscena(root, { toma } = {}, opciones = {}) {
  const completados = [];
  const omitidos = [];
  let detenidoEn = null;
  const estado0 = estudio.leerEstado(root);
  const clips0 = estado0.storyboard?.clips || [];
  const indices = clips0.map((c, i) => i).filter((i) => !Number(toma) || Number(clips0[i].toma || 1) === Number(toma));
  for (const i of indices) {
    let estado = estudio.leerEstado(root);
    let clip = (estado.storyboard?.clips || [])[i];
    if (!clip) continue;
    const codigo = `T${String(Number(clip.toma || 1)).padStart(2, "0")}-C${String(indices.indexOf(i) + 1).padStart(2, "0")}`;
    if (estudio.estadoEnDisco(root, clip.video) === "ok") { omitidos.push(codigo); continue; }
    // El plan es gratis: si falta, nace en codigo.
    if (!clip.plan) {
      clip.plan = estudio.construirPlanClip(root, estado, i);
      estudio.guardarEstado(root, estado);
      estado = estudio.leerEstado(root);
      clip = estado.storyboard.clips[i];
    }
    const plan = clip.plan || {};
    // Paso fotograma (pagado, compuerta dentro de componer).
    if (estudio.estadoEnDisco(root, clip.fotograma) !== "ok") {
      // [CORRECCION EN VIVO, 2026-12-05] La accion de trabajo
      // es el promptFotograma del plan (el prompt de
      // produccion del storyboard), NO el resumen en
      // descripcion: la primera ejecucion real compuso con
      // el resumen y los fotogramas salieron genericos, sin
      // relacion con la pelicula (juicio de Luis).
      const accion = String(plan.promptFotograma || plan.accion || clip.descripcion || "").trim();
      if (!accion) {
        detenidoEn = { clip: codigo, paso: "fotograma", motivo: "sin-accion", error: "El plan no trae accion (el storyboard no describe el plano): sin accion no hay fotograma que componer." };
        break;
      }
      marcarEjecucion(root, i, "fotograma");
      const personajes = (plan.referencias?.personajes || []).map((p) => p.nombre).filter(Boolean);
      const locacion = plan.referencias?.locacion?.nombre || undefined;
      const r = await ejecutarComponerFotograma(root, { indice: i, personajes, locacion, accion });
      marcarEjecucion(root, i, null);
      if (!r.ok) {
        detenidoEn = { clip: codigo, paso: "fotograma", motivo: String(r.error || "").includes("COMPUERTA") ? "compuerta" : "error", error: r.error, cotizacion: r.cotizacion };
        break;
      }
      estado = estudio.leerEstado(root);
      clip = estado.storyboard.clips[i];
    }
    // Paso video (pagado, compuerta dentro de la herramienta).
    if (estudio.estadoEnDisco(root, clip.video) !== "ok") {
      marcarEjecucion(root, i, "video");
      const r = await ejecutarVideoBuzzy(root, { indice: i, alcance: "principal" }, opciones);
      marcarEjecucion(root, i, null);
      if (!r.ok) {
        detenidoEn = { clip: codigo, paso: "video", motivo: String(r.error || "").includes("COMPUERTA") ? "compuerta" : "error", error: r.error, cotizacion: r.cotizacion };
        break;
      }
    }
    completados.push(codigo);
  }
  return {
    ok: !detenidoEn,
    completados,
    omitidos,
    detenidoEn,
    completada: !detenidoEn && completados.length + omitidos.length === indices.length,
    resumen: detenidoEn
      ? `La ejecucion se detuvo en ${detenidoEn.clip} (paso ${detenidoEn.paso}, motivo ${detenidoEn.motivo}): ${detenidoEn.error} Completados: ${completados.join(", ") || "ninguno"}. Lo hecho se conserva; nada se reintento solo.`
      : `Escena ejecutada en orden: ${completados.join(", ") || "sin clips nuevos"}${omitidos.length ? `; ya estaban: ${omitidos.join(", ")}` : ""}.`,
  };
}

function registerEstudioTools(dispatcher, { rootPath, canWrite = false } = {}) {
  if (!dispatcher || !rootPath) return dispatcher;
  const root = rootPath;

  dispatcher.register({
    name: "estudio_estado",
    description:
      "Lee el estado de la produccion de CineditCore del proyecto activo: si hay guion oficial (o archivos candidatos), cuantos personajes y locaciones hay y cuantos ya tienen retrato u hoja, cuantos clips tiene el storyboard y si esta aprobado, los ajustes confirmados (formato, estilo, casting, calidad, duracion) y el costo estimado de producir los clips en video. Usala para saber donde va la produccion antes de actuar.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        return { ok: true, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_contenido",
    description:
      "Devuelve el contenido completo de la produccion: la biblia (personajes con su descripcion, bloque fijo, retrato y hoja), las locaciones (descripcion, bloque y referencia) y los clips del storyboard (toma, descripcion, prompt, duracion, modo, fotograma y video). Es la materia con la que se componen los prompts de cada generacion.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        const estado = estudio.leerEstado(root);
        return {
          ok: true,
          biblia: estado.biblia || [],
          locaciones: estado.locaciones || [],
          clips: estado.storyboard?.clips || [],
        };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_leer_guion",
    description:
      "Lee el texto completo del guion oficial cargado en el proyecto de CineditCore. Si aun no hay guion oficial, devuelve el error y estudio_estado muestra los archivos candidatos del proyecto.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        const r = estudio.leerGuion(root);
        if (!r.ok) return r;
        return { ok: true, texto: r.texto, caracteres: r.texto.length, guion: r.guion };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  if (!canWrite) return dispatcher;

  dispatcher.register({
    name: "estudio_cargar_guion",
    write: true,
    description:
      "Carga el guion oficial de la produccion: con «contenido» guarda el texto que el usuario pego en el chat (y «nombre» su nombre original); con «archivo» adopta un archivo .md/.txt que ya vive en el proyecto. Un guion nuevo invalida el storyboard aprobado anterior.",
    schema: {
      type: "object",
      properties: {
        contenido: { type: "string" },
        nombre: { type: "string" },
        archivo: { type: "string" },
      },
    },
    execute: async (toolInput = {}) => {
      try {
        let r;
        if (String(toolInput.archivo || "").trim()) {
          r = estudio.usarArchivoComoGuion(root, String(toolInput.archivo));
        } else if (String(toolInput.contenido || "").trim()) {
          r = estudio.cargarGuion(root, String(toolInput.nombre || "guion"), String(toolInput.contenido));
        } else {
          return { ok: false, error: "Pasa el texto del guion en «contenido» o el nombre de un archivo del proyecto en «archivo»." };
        }
        if (!r.ok) return r;
        return { ok: true, guion: { nombreOriginal: r.guion?.nombreOriginal || "", analisis: r.guion?.analisis || null }, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_guardar_biblia",
    write: true,
    description:
      "Guarda la biblia de la produccion: la lista de personajes (nombre, descripcion en espanol, bloque fijo en ingles que se pega identico en cada prompt) y la de locaciones (nombre, descripcion, bloque). Las imagenes no van aqui: llegan despues con estudio_anotar o estudio_registrar_foto.",
    schema: {
      type: "object",
      properties: {
        personajes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              nombre: { type: "string" },
              descripcion: { type: "string" },
              bloque: { type: "string" },
            },
            required: ["nombre"],
          },
        },
        locaciones: {
          type: "array",
          items: {
            type: "object",
            properties: {
              nombre: { type: "string" },
              descripcion: { type: "string" },
              bloque: { type: "string" },
            },
            required: ["nombre"],
          },
        },
      },
    },
    execute: async (toolInput = {}) => {
      try {
        const r = estudio.guardarBiblia(root, toolInput.personajes, toolInput.locaciones);
        if (!r.ok) return r;
        return { ok: true, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_guardar_ajustes",
    write: true,
    description:
      "Guarda los ajustes confirmados por el usuario en la entrevista de direccion: formato (16:9, 9:16 o 1:1), calidad (480p, 720p o 1080p), duracion por clip (5 o 10 segundos), estilo visual (real, animado, 3d o anime), la direccion de casting, el motor, la CARTA DE LOOK de la pelicula (paleta, temperatura, contraste y textura: la hereda cada plan en su campo look y viaja al prompt como bloque de estilo) y el ALCANCE de produccion (todo, o el rango de tomas de la escena o capitulo que se va a producir). Cada confirmacion del chat aterriza aqui y queda en el estado de la produccion.",
    schema: {
      type: "object",
      properties: {
        formato: { type: "string", enum: ["16:9", "9:16", "1:1"] },
        calidad: { type: "string", enum: ["480p", "720p", "1080p"] },
        duracion: { type: "number", enum: [5, 10] },
        estilo: { type: "string", enum: ["real", "animado", "3d", "anime"] },
        casting: { type: "string" },
        motor: { type: "string" },
        look: { type: "string", description: "La carta de look de la pelicula (skill cine-color-look): paleta, temperatura, contraste y textura en una frase. Cada plan la hereda en su campo look; sin carta declarada, los planes aplican la carta neutra por defecto y lo declaran." },
        alcance: {
          type: "object",
          description: "El tramo que se va a producir: tipo todo|toma|capitulo y el rango de tomas desde/hasta (un capitulo se guarda como el rango de tomas que lo forman).",
          properties: {
            tipo: { type: "string", enum: ["todo", "toma", "capitulo"] },
            desde: { type: "number" },
            hasta: { type: "number" },
          },
        },
      },
    },
    execute: async (toolInput = {}) => {
      try {
        const r = estudio.guardarAjustes(root, toolInput);
        if (!r.ok) return r;
        return { ok: true, ajustes: r.estado.ajustes, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_registrar_foto",
    write: true,
    description:
      "Registra una foto que el usuario subio (en el chat o desde un archivo) como referencia oficial: de un personaje o una locacion de la biblia (queda amarrada a ese nombre, tal cual, sin regenerarla), o como referencia de ESTILO de toda la pieza (tipo estilo, sin nombre de biblia: se copia al proyecto y su ruta se suma a las referencias de cada fotograma). Personaje y locacion deben existir ya en la biblia; si no existen, la herramienta lo dice y no copia nada.",
    schema: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        tipo: { type: "string", enum: ["personaje", "locacion", "estilo"] },
        rutaOrigen: { type: "string", description: "Ruta de un archivo de imagen que ya existe (adjunto del chat o archivo del usuario)." },
        datosBase64: { type: "string", description: "La imagen en base64, si no hay archivo de origen." },
        extension: { type: "string", description: "png, jpg, jpeg o webp; obligatoria con datosBase64, opcional con rutaOrigen." },
      },
      required: ["tipo"],
    },
    execute: async (toolInput = {}) => {
      try {
        const nombre = String(toolInput.nombre || "").trim();
        const tipo = ["personaje", "locacion", "estilo"].includes(toolInput.tipo) ? toolInput.tipo : "personaje";
        if (tipo !== "estilo" && !nombre) return { ok: false, error: "Falta el nombre del personaje o la locacion." };
        const estado = estudio.leerEstado(root);
        const existe =
          tipo === "estilo"
            ? true
            : tipo === "personaje"
              ? (estado.biblia || []).some((p) => p.nombre === nombre)
              : (estado.locaciones || []).some((l) => l.nombre === nombre);
        if (!existe) {
          return {
            ok: false,
            error: `No hay ${tipo === "personaje" ? "un personaje" : "una locacion"} llamada «${nombre}» en la biblia: primero hay que crearla con estudio_guardar_biblia.`,
          };
        }
        let datos;
        let ext = estudio.extensionFotoValida(toolInput.extension || "");
        if (String(toolInput.rutaOrigen || "").trim()) {
          const origen = path.resolve(String(toolInput.rutaOrigen));
          if (!ext) ext = estudio.extensionFotoValida(path.extname(origen));
          if (!ext) return { ok: false, error: "Formato no admitido: la foto debe ser PNG, JPG o WEBP." };
          try {
            datos = fs.readFileSync(origen);
          } catch {
            return { ok: false, error: `No se pudo leer la foto en ${origen}.` };
          }
        } else if (String(toolInput.datosBase64 || "").trim()) {
          if (!ext) return { ok: false, error: "Con datosBase64 hay que declarar la extension (png, jpg, jpeg o webp)." };
          datos = Buffer.from(String(toolInput.datosBase64), "base64");
          if (!datos.length) return { ok: false, error: "La foto llego vacia." };
        } else {
          return { ok: false, error: "Pasa la foto como rutaOrigen (archivo) o como datosBase64 + extension." };
        }
        const dir = path.join(path.resolve(root), "public", "assets");
        fs.mkdirSync(dir, { recursive: true });
        const ruta = path.join(dir, estudio.nombreFotoSubida(tipo === "estilo" ? "estilo" : nombre, ext, Date.now()));
        fs.writeFileSync(ruta, datos);
        if (tipo === "personaje") estudio.guardarRetratos(root, { [nombre]: ruta }, {});
        else if (tipo === "locacion") estudio.guardarRetratos(root, {}, { [nombre]: ruta });
        if (tipo === "estilo") {
          return { ok: true, ruta, tipo, nota: "Referencia de estilo guardada en el proyecto: suma esta ruta a referenciasRutas en cada fotograma para que la composicion la respete.", ...resumenCorto(root) };
        }
        return { ok: true, ruta, nombre, tipo, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_guardar_storyboard",
    write: true,
    description:
      "Guarda el storyboard de la produccion: la lista de clips en orden (toma, descripcion en espanol que lee el usuario, prompt tecnico en ingles con los bloques fijos pegados identicos, duracion 5 o 10, modo DIRECTA o IMPLICACION). Guardar un storyboard nuevo lo deja sin aprobar.",
    schema: {
      type: "object",
      properties: {
        clips: {
          type: "array",
          items: {
            type: "object",
            properties: {
              toma: { type: "number" },
              descripcion: { type: "string" },
              prompt: { type: "string" },
              duracion: { type: "number", enum: [5, 10] },
              modo: { type: "string", enum: ["DIRECTA", "IMPLICACION"] },
            },
            required: ["prompt"],
          },
        },
      },
      required: ["clips"],
    },
    execute: async (toolInput = {}) => {
      try {
        const r = estudio.guardarStoryboard(root, toolInput.clips);
        if (!r.ok) return r;
        return { ok: true, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_aprobar_storyboard",
    write: true,
    description:
      "Marca el storyboard como aprobado por el usuario. Sin storyboard aprobado no hay produccion de videos: es la compuerta que el usuario cruza en el chat despues de juzgar los fotogramas.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        const r = estudio.aprobarStoryboard(root);
        if (!r.ok) return r;
        return { ok: true, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_anotar",
    write: true,
    description:
      "Anota en el estado las imagenes y videos que ya se generaron o se produjeron, para que el tablero y la produccion sepan que existe cada cosa: retratos y referencias de locacion y hojas por nombre de personaje/locacion; fotogramas (con su firma de procedencia fotogramasRef y sus errores fotogramasErrores) y videos por indice de clip (empezando en 0). Lo que no exista se reporta en «errores» sin tumbar el resto.",
    schema: {
      type: "object",
      properties: {
        retratos: { type: "object", additionalProperties: { type: "string" } },
        referencias: { type: "object", additionalProperties: { type: "string" } },
        hojas: { type: "object", additionalProperties: { type: "string" } },
        fotogramas: { type: "object", additionalProperties: { type: "string" } },
        fotogramasRef: { type: "object", additionalProperties: { type: "string" } },
        fotogramasErrores: { type: "object", additionalProperties: { type: "string" } },
        videos: { type: "object", additionalProperties: { type: "string" } },
        verificaciones: { type: "object", additionalProperties: { type: "object" }, description: "Por indice de clip: { cumple: boolean, notas: string } — el registro de revision del fotograma contra la descripcion de su toma (quien se ve, si se reconoce, si la accion es la del guion). Sin este registro el fotograma no se presenta como listo." },
      },
    },
    execute: async (toolInput = {}) => {
      try {
        const errores = [];
        const aplicados = { retratos: 0, referencias: 0, hojas: 0, fotogramas: 0, videos: 0 };
        const estado = estudio.leerEstado(root);
        const nombresBiblia = new Set((estado.biblia || []).map((p) => p.nombre));
        const nombresLoc = new Set((estado.locaciones || []).map((l) => l.nombre));
        const totalClips = (estado.storyboard?.clips || []).length;

        const retratos = toolInput.retratos || {};
        const referencias = toolInput.referencias || {};
        const retratosOk = {};
        const referenciasOk = {};
        for (const [nombre, ruta] of Object.entries(retratos)) {
          if (nombresBiblia.has(nombre)) { retratosOk[nombre] = ruta; aplicados.retratos += 1; }
          else errores.push(`Retrato para «${nombre}»: ese personaje no esta en la biblia.`);
        }
        for (const [nombre, ruta] of Object.entries(referencias)) {
          if (nombresLoc.has(nombre)) { referenciasOk[nombre] = ruta; aplicados.referencias += 1; }
          else errores.push(`Referencia para «${nombre}»: esa locacion no esta en la biblia.`);
        }
        if (Object.keys(retratosOk).length || Object.keys(referenciasOk).length) {
          estudio.guardarRetratos(root, retratosOk, referenciasOk);
        }

        for (const [nombre, ruta] of Object.entries(toolInput.hojas || {})) {
          const r = estudio.guardarHoja(root, nombre, ruta);
          if (r.ok) aplicados.hojas += 1;
          else errores.push(`Hoja de «${nombre}»: ${r.error || "no se pudo anotar."}`);
        }

        const fotogramas = toolInput.fotogramas || {};
        const fotogramasRef = toolInput.fotogramasRef || {};
        const fotogramasErrores = toolInput.fotogramasErrores || {};
        const indices = new Set([...Object.keys(fotogramas), ...Object.keys(fotogramasRef), ...Object.keys(fotogramasErrores)]);
        const fotOk = {};
        const refOk = {};
        const errOk = {};
        for (const indice of indices) {
          const n = Number(indice);
          if (!Number.isInteger(n) || n < 0 || n >= totalClips) {
            errores.push(`Fotograma del clip ${indice}: ese clip no existe (hay ${totalClips}).`);
            continue;
          }
          if (fotogramas[indice] !== undefined) { fotOk[indice] = fotogramas[indice]; aplicados.fotogramas += 1; }
          if (fotogramasRef[indice] !== undefined) refOk[indice] = fotogramasRef[indice];
          if (fotogramasErrores[indice] !== undefined) errOk[indice] = fotogramasErrores[indice];
        }
        if (Object.keys(fotOk).length || Object.keys(refOk).length || Object.keys(errOk).length) {
          estudio.guardarFotogramas(root, fotOk, refOk, errOk);
        }

        for (const [indice, ruta] of Object.entries(toolInput.videos || {})) {
          const r = estudio.guardarVideoClip(root, Number(indice), ruta);
          if (r.ok) aplicados.videos += 1;
          else errores.push(`Video del clip ${indice}: ${r.error || "no se pudo anotar."}`);
        }

        for (const [indice, ver] of Object.entries(toolInput.verificaciones || {})) {
          const r = estudio.guardarVerificacion(root, Number(indice), ver || {});
          if (r.ok) aplicados.verificaciones = (aplicados.verificaciones || 0) + 1;
          else errores.push(`Verificacion del clip ${indice}: ${r.error || "no se pudo registrar."}`);
        }

        return { ok: errores.length === 0, aplicados, errores, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_montar",
    write: true,
    timeoutMs: 300_000,
    description:
      "Hace el montaje final de la produccion: une en orden todos los clips del storyboard que ya tienen video en UN solo MP4 (pelicula-final.mp4 en public/assets) y lo anota en el estado. En el modo musical, pasa cancionRuta (la cancion que ya vive en el proyecto) y queda como la pista de audio del video, recortada a su largo. Si falta el motor de montaje o un clip perdio su video, lo declara sin fingir el archivo.",
    schema: {
      type: "object",
      properties: {
        cancionRuta: { type: "string", description: "Ruta de la cancion dentro del proyecto (solo video musical)." },
        nombreSalida: { type: "string", description: "Nombre del archivo final, sin extension. Default: pelicula-final." },
        tomas: { type: "array", items: { type: "number" }, description: "Alcance puntual: montar solo los clips de estas tomas. Si se omite, manda el alcance guardado en los ajustes." },
      },
    },
    execute: async (toolInput = {}) => {
      try {
        const { montarProyecto } = require("./estudio-montaje");
        const r = await montarProyecto(root, toolInput);
        if (!r.ok) return r;
        return { ...r, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_verificar_activos",
    description:
      "Verifica contra el DISCO cada activo registrado en la produccion: por personaje su retrato y su hoja, por locacion su placa de referencia, por clip su fotograma y su video. Cada uno se reporta como ok, sin-registrar o no-esta-en-el-disco. Usala antes de componer cualquier fotograma: componer con una referencia que no esta en el disco quema llamadas pagadas en fallos.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        return { ok: true, ...estudio.verificarActivos(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_reparar_referencias",
    write: true,
    description:
      "Repara las referencias de la produccion que apuntan a archivos que no estan en el disco: busca en public/assets un archivo cuyo nombre coincide con el personaje o la locacion (sin acentos ni mayusculas) y re-apunta el estado a ese archivo real. Devuelve que reparo y que no pudo reparar. No toca las referencias que ya resuelven bien. Usala cuando estudio_verificar_activos reporte activos no-esta-en-el-disco.",
    schema: { type: "object", properties: {} },
    execute: async () => {
      try {
        const r = estudio.repararReferencias(root);
        return { ok: true, ...r, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_componer_fotograma",
    write: true,
    timeoutMs: 300_000,
    description:
      "Compone el fotograma de UN clip del storyboard con la llamada ARMADA POR EL SISTEMA: tu declaras el indice del clip, los personajes que salen (por nombre de la biblia), la locacion (por nombre) y la accion (y la camara si aplica); el sistema adjunta en orden fijo la hoja o el retrato de cada personaje y la placa de la locacion, impone el estilo, el casting y los bloques fijos de la biblia, verifica que cada referencia exista en el disco ANTES de gastar, genera con Kontext multi y anota el fotograma en su clip con su procedencia. Si falta un activo o no esta en el disco, se niega sin gastar y te dice cual. Para los clips del storyboard usa ESTA herramienta, no generate_image con referencias armadas a mano. El fotograma sale con el PASE DE IDENTIDAD ya aplicado por el sistema (impone la cara del primer personaje declarado con foto de la biblia): son DOS llamadas de imagen en total, y la salida declara el pase en su campo paseIdentidad.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip en el storyboard, empezando en 0." },
        personajes: { type: "array", items: { type: "string" }, description: "Nombres de los personajes de la biblia que salen en la escena." },
        locacion: { type: "string", description: "Nombre de la locacion de la escena." },
        accion: { type: "string", description: "Lo que pasa en la escena, en ingles, concreto y filmable (quien hace que, con quien, donde dentro del lugar)." },
        camara: { type: "string", description: "Encuadre y camara en ingles (opcional): tipo de plano, angulo, movimiento sugerido." },
        motor: { type: "string", description: "Motor de composicion (opcional): «kontext» (el default) o «nano-banana» (google/nano-banana-2.1/edit, la familia del fotograma aprobado de esta produccion; compone mejor con varias referencias retrato)." },
        rehacer: { type: "boolean", description: "Solo si el usuario ordeno REEMPLAZAR el fotograma que el clip ya tiene en el disco: sin esto, componer un clip con fotograma existente se niega para no gastar la llamada ni pisar el fotograma vigente." },
      },
      required: ["indice", "accion"],
    },
    execute: async (toolInput = {}) => ejecutarComponerFotograma(root, toolInput),
  });

  dispatcher.register({
    name: "estudio_pase_identidad",
    write: true,
    timeoutMs: 300_000,
    description:
      "Aplica el PASE DE IDENTIDAD al fotograma YA anotado de un clip: toma la cara del personaje de la biblia (su hoja o su retrato) y la impone sobre el fotograma con el modelo de consistencia de sujeto de fal (google/nano-banana-2.1/edit), sin tocar el resto de la escena. Es la respuesta cuando un fotograma compuesto se PARECE al personaje pero no ES el personaje. El resultado reemplaza al fotograma del clip y nace SIN verificar: el juicio de identidad es del usuario, con sus ojos. Cuesta una llamada de imagen (~$0.04 USD).",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip cuyo fotograma recibe el pase, empezando en 0." },
        personaje: { type: "string", description: "Nombre del personaje de la biblia cuya cara se impone (acepta la variante evidente: «Javier» resuelve a «Javier niño» si es la unica candidata)." },
      },
      required: ["indice", "personaje"],
    },
    execute: async (toolInput = {}) => ejecutarPaseIdentidad(root, toolInput),
  });

  dispatcher.register({
    name: "estudio_cotizar",
    write: false,
    timeoutMs: 30_000,
    description:
      "COTIZA un clip (o los de una toma) sin gastar nada (FASE 3, la compuerta): por cada paso pagado declara motor, modelo y costo estimado — el fotograma con fal (composicion + pase de identidad) y el video con Buzzy (creditos estimados segun la duracion sugerida del plan y la tarifa del catalogo observado). Es la tarjeta que se presenta al usuario ANTES de pedir autorizacion para generar. Sin plan generado, la cotizacion lo deriva en el momento.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip a cotizar (opcional si se pasa «toma»)." },
        toma: { type: "number", description: "Numero de toma (opcional): cotiza todos sus clips." },
      },
      required: [],
    },
    execute: async (toolInput = {}) => {
      try {
        const estado = estudio.leerEstado(root);
        const clips = estado.storyboard?.clips || [];
        if (!clips.length) return { ok: false, error: "El storyboard no tiene clips: no hay nada que cotizar." };
        const indices = [];
        if (Number(toolInput.toma)) clips.forEach((c, i) => { if (Number(c.toma || 1) === Number(toolInput.toma)) indices.push(i); });
        else if (toolInput.indice !== undefined && toolInput.indice !== null && toolInput.indice !== "") indices.push(Number(toolInput.indice));
        else clips.forEach((_, i) => indices.push(i));
        const cotizaciones = indices.map((i) => estudio.cotizarClip(root, estado, i)).filter(Boolean);
        if (!cotizaciones.length) return { ok: false, error: "Ningun clip coincide con lo pedido." };
        const totalCreditos = cotizaciones.reduce((n, c) => n + (c.pasos.find((p) => p.paso === "video")?.creditosEstimados || 0), 0);
        return { ok: true, modoAutorizacion: estado.ajustes?.modoAutorizacion === "auto" ? "auto" : "ask", cotizaciones, totalCreditosBuzzyEstimados: Math.round(totalCreditos * 10) / 10 };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_autorizar",
    write: true,
    timeoutMs: 30_000,
    description:
      "Registra la AUTORIZACION del usuario para un paso pagado de un clip (FASE 3, la compuerta): paso «fotograma» o «video», con el motor, el modelo y el costo que se le presentaron en la cotizacion. Solo se llama DESPUES de que el usuario aprobo la cotizacion en el chat (en modo Ask); la autorizacion se consume en el primer uso. En modo Auto (ajustes.modoAutorizacion = «auto») no hace falta: el sistema la registra solo al generar. Jamas la registres sin la aprobacion del usuario en este turno.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip autorizado." },
        paso: { type: "string", description: "«fotograma» o «video»." },
        motor: { type: "string", description: "Motor aprobado (opcional; se toma de la cotizacion si falta)." },
        modelo: { type: "string", description: "Modelo aprobado (opcional)." },
        costoDeclarado: { type: "string", description: "Costo que se presento al usuario (opcional; se toma de la cotizacion si falta)." },
      },
      required: ["indice", "paso"],
    },
    execute: async (toolInput = {}) => {
      try {
        const indice = Number(toolInput.indice);
        const paso = String(toolInput.paso || "");
        if (!["fotograma", "video"].includes(paso)) return { ok: false, error: "El paso debe ser «fotograma» o «video»." };
        const estado = estudio.leerEstado(root);
        const cot = estudio.cotizarClip(root, estado, indice);
        if (!cot) return { ok: false, error: `No existe el clip ${toolInput.indice}.` };
        const pasoCot = cot.pasos.find((p) => p.paso === paso) || {};
        const r = estudio.registrarAutorizacion(root, {
          indice,
          paso,
          motor: String(toolInput.motor || pasoCot.motor || ""),
          modelo: String(toolInput.modelo || pasoCot.modelo || ""),
          costoDeclarado: String(toolInput.costoDeclarado || pasoCot.costo || ""),
        });
        return { ok: true, autorizacion: r.autorizacion, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_ejecutar_escena",
    write: true,
    timeoutMs: 3_600_000,
    description:
      "EJECUTA la produccion de una escena (toma) EN CODIGO, plano por plano y EN ORDEN (FASE 4): por cada clip genera su plan si falta (gratis), compone su fotograma si falta y genera su video si falta, respetando la compuerta de autorizacion en cada paso pagado. Al primer fallo o a la primera compuerta sin autorizacion SE DETIENE, conserva lo hecho y reporta el clip, el paso y el motivo: jamas reintenta solo ni presenta una escena incompleta como completa. El avance queda en el canvas (el nodo del paso en curso). Usala cuando el usuario ordene producir una escena; para un solo clip suelto, las herramientas individuales siguen siendo el camino.",
    schema: {
      type: "object",
      properties: {
        toma: { type: "number", description: "Numero de toma (escena) a ejecutar. Sin toma, ejecuta todo el storyboard en orden." },
      },
      required: [],
    },
    execute: async (toolInput = {}) => {
      try {
        const r = await ejecutarEscena(root, { toma: toolInput.toma });
        return { ...r, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_generar_planes",
    write: true,
    timeoutMs: 60_000,
    description:
      "Genera el PLAN COMO ARTEFACTO de los clips del storyboard (FASE 2 del metodo): un documento por plano derivado en codigo del storyboard y del guion oficial — accion, encuadre, referencias con su verdad de disco (retratos de la biblia, locacion, plano anterior), dialogo VERBATIM extraido del fragmento de la toma, sonido, duracion sugerida con su razon (que el dialogo quepa completo), la lista de revision posterior y los pendientes que viajan del plano anterior. Lo que el guion no especifica queda DECLARADO en el plan (noEspecificado), nunca inventado. Sin plan no se genera ningun fotograma ni video: esta es la compuerta previa a todo gasto. No cuesta nada (no llama a ningun motor). Con «toma» genera solo los planes de esa toma; sin ella, los de todo el storyboard.",
    schema: {
      type: "object",
      properties: {
        toma: { type: "number", description: "Numero de toma (opcional): limita los planes a los clips de esa toma." },
      },
      required: [],
    },
    execute: async (toolInput = {}) => {
      try {
        const r = estudio.generarPlanes(root, { toma: Number(toolInput.toma) || 0 });
        if (!r.ok) return { ok: false, error: r.error };
        const planes = (r.estado.storyboard?.clips || []).map((c) => c.plan).filter(Boolean);
        return {
          ok: true,
          generados: r.generados,
          conDialogo: r.conDialogo,
          codigos: r.codigos,
          sinEspecificar: planes.reduce((n, p) => n + (p.noEspecificado || []).length, 0),
          ...resumenCorto(root),
        };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_desglosar_toma",
    write: true,
    timeoutMs: 60_000,
    description:
      "DESGLOSA una toma del guion oficial POR MOMENTOS, en codigo y sin costo (REGLA DE LUIS, 2026-12-07): un momento = un clip = una accion o UN turno de dialogo. El bloque narrativo previo al primer dialogo queda como clip sin dialogo (aunque traiga varias acciones encadenadas); cada turno de dialogo queda como un clip con SOLO su linea verbatim asignada en el campo dialogo del clip — las acotaciones entre turnos viajan pegadas a la descripcion del clip que sigue y la narrativa tras el ultimo dialogo cierra como clip sin dialogo. Los momentos nacen con duracion 10 (la util del modelo, minimo del H3: nunca 5 para un momento con accion o dialogo) y la marca de desglose, para que su plan presupueste solo su linea. REEMPLAZA los clips anteriores de ESA toma en el storyboard (los de otras tomas quedan intactos, con su plan y su video) y el storyboard vuelve a quedar sin aprobar. Es el paso previo a estudio_generar_planes al producir una toma: con el desglose, ningun clip hereda el dialogo de la toma ni las voces salen apretadas.",
    schema: {
      type: "object",
      properties: {
        toma: { type: "number", description: "Numero de toma (escena) a desglosar por momentos." },
      },
      required: ["toma"],
    },
    execute: async (toolInput = {}) => {
      try {
        const toma = Number(toolInput.toma);
        if (!Number.isInteger(toma) || toma < 1) return { ok: false, error: "Falta el numero de toma (entero desde 1)." };
        const d = estudio.desglosarToma(root, toma);
        if (!d.ok) return { ok: false, error: d.error };
        const g = estudio.guardarDesgloseToma(root, toma, d.momentos);
        if (!g.ok) return { ok: false, error: g.error };
        return {
          ok: true,
          toma,
          momentos: g.momentos,
          reemplazados: g.reemplazados,
          conDialogo: d.momentos.filter((m) => (m.dialogo || []).length).length,
          detalle: d.momentos.map((m, k) => ({
            momento: k + 1,
            descripcion: m.descripcion,
            dialogo: (m.dialogo || []).map((x) => `${x.personaje}: ${x.linea}`),
          })),
          ...resumenCorto(root),
        };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_ajustar_clip",
    write: true,
    timeoutMs: 60_000,
    description:
      "AJUSTE DEL DIRECTOR sobre el plan de UN clip (especialistas P1, 2026-12-07): corrige a mano los campos que el plan deriva del guion — el TRATAMIENTO de una escena sensible (directo, sugerido o elidido; skill cine-escenas-sensibles), el REGISTRO de la actuacion y el GESTO CLAVE (skill cine-actuacion) — cuando la derivacion no acierta o la direccion decide otra cosa. El ajuste queda guardado en el plan (plan.ajusteDirector) y SOBREVIVE a la regeneracion de planes: construirPlanClip lo aplica sobre la derivacion con el origen declarado, igual que ya hace con el encuadre. Pasar un campo en cadena vacia retira su ajuste y vuelve la derivacion. Si el clip aun no tiene plan, lo construye primero. No genera nada y no cuesta: solo escribe el plan del clip indicado.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip en el storyboard, empezando en 0." },
        tratamiento: { type: "string", enum: ["directo", "sugerido", "elidido", ""], description: "El tratamiento que manda sobre la derivacion del plan. Cadena vacia: retira el ajuste y vuelve la derivacion." },
        registro: { type: "string", description: "El registro de la actuacion que manda sobre la derivacion (p. ej. «contenido, en voz baja»). Cadena vacia: retira el ajuste." },
        gestoClave: { type: "string", description: "El gesto clave del momento que manda sobre la derivacion. Cadena vacia: retira el ajuste." },
      },
      required: ["indice"],
    },
    execute: async (toolInput = {}) => {
      try {
        const cambios = {};
        for (const k of ["tratamiento", "registro", "gestoClave"]) {
          if (Object.prototype.hasOwnProperty.call(toolInput, k)) cambios[k] = toolInput[k];
        }
        const r = estudio.ajustarClip(root, toolInput.indice, cambios);
        if (!r.ok) return { ok: false, error: r.error };
        return { ok: true, indice: r.indice, ajusteDirector: r.ajusteDirector, plan: r.plan, ...resumenCorto(root) };
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_generar_video_buzzy",
    write: true,
    timeoutMs: 900_000,
    description:
      "Genera el VIDEO de UN clip del storyboard con Buzzy haciendo TODO el protocolo por dentro, en codigo. DOS FUENTES (parametro fuente): (a) \"fotograma\" (default): el video nace del fotograma YA anotado del clip (con su pase de identidad), que se sube y va como unica imagen de referencia; el modelo default es Seedance 2.0. (b) \"referencias\": el contrato real con el que Buzzy produjo los planos de Violeta — los retratos de los personajes PRESENTES en el plan del clip y la placa de locacion van como image_urls de referencia (en ese orden), el video del clip anterior como video_urls de continuidad, y el prompt se arma en codigo con la estructura de Buzzy (identificacion <<<image_N>>>, accion, dialogo verbatim del plan con audio en espanol mexicano); el modelo default en este modo es MiniMax-H3 (audio nativo) y NO se necesita fotograma compuesto. En ambos modos la herramienta sube los archivos (URL prefirmada, PUT y confirmacion), resuelve el modelo REAL desde list_model de Buzzy (el parametro modelo manda: con un modelo declarado usa SOLO ese), sigue la tarea con get_task hasta que termina, descarga el MP4 a public/assets y lo anota en el clip (clip.video). El precio de un modelo se lee de list_model (llamalo con mcp_invoke si necesitas cotizar ANTES de generar: estudio_cotizar solo cotiza el camino fotograma/Seedance) y el resultado de la generacion reporta los creditos reales consumidos. DURACION (regla de Luis): las escenas con peso (dialogo, protagonista, accion clave) se generan a la MAYOR duracion que el modelo permita (alcance \"principal\", el default), porque en la edicion se escogen los mejores segundos; solo las tomas de apoyo o de menor valor (transiciones, ambientes, detalles) van cortas (alcance \"apoyo\"). Tu solo declaras el indice del clip, la fuente, el alcance segun el peso de la escena y, si hace falta, el movimiento. NUNCA armes la subida ni la generacion a mano con mcp_invoke: este es el unico camino de video con Buzzy. En modo fotograma, si el clip no tiene fotograma en el disco, se niega sin gastar; en modo referencias se niega si falta un retrato o la placa del plan. Si el usuario pide CAMBIAR algo de un video ya generado (un elemento, la locacion, dia a noche), vuelve a llamar ESTA herramienta para ese clip declarando el cambio en el movimiento: se genera la version nueva y reemplaza a la anterior en el storyboard.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip en el storyboard, empezando en 0." },
        movimiento: { type: "string", description: "Movimiento y accion del video en ingles, concreto y filmable (opcional: si falta, se deriva del texto del clip). Para una version corregida, describe aqui el cambio pedido (p. ej. la misma escena de noche)." },
        alcance: { type: "string", description: "\"principal\" (default): la mayor duracion que el modelo permita, para escenas con peso. \"apoyo\": duracion corta, solo para tomas de apoyo o de menor valor." },
        fuente: { type: "string", description: "\"fotograma\" (default): el video nace del fotograma compuesto. \"referencias\": el contrato real de Buzzy (asi salieron los planos de Violeta): los retratos de los personajes PRESENTES en el plan del clip y la placa de locacion van como image_urls de referencia, el video del clip anterior como video_urls de continuidad, y el prompt se arma con la estructura de Buzzy (identificacion <<<image_N>>>, dialogo verbatim del plan y sonido). Con referencias el modelo default es MiniMax-H3 (audio nativo). Usala cuando el fotograma compuesto no de la escena." },
        modelo: { type: "string", description: "Modelo concreto a usar, por su nombre en el catalogo (opcional). Default: Seedance 2.0 en fuente fotograma; MiniMax-H3 en fuente referencias. Con un modelo declarado, la herramienta usa SOLO ese modelo: si el plan lo rechaza, lo declara sin caer a otro. El precio del modelo se lee de list_model de Buzzy (via mcp_invoke) y el consumo real llega en el resultado." },
      },
      required: ["indice"],
    },
    execute: async (toolInput = {}) => {
      try {
        return await ejecutarVideoBuzzy(root, toolInput);
      } catch (err) {
        return fallo(err);
      }
    },
  });

  dispatcher.register({
    name: "estudio_generar_video_local",
    write: true,
    timeoutMs: 3_600_000,
    description:
      "Genera el VIDEO de UN clip animando su fotograma anotado con el motor de ComfyUI del usuario (local en su maquina o remoto en un servidor rentado, segun la baseUrl de la config): cuesta $0 en creditos, sin servicios de generacion externos. La herramienta hace todo el protocolo por dentro (descubre los modelos reales del servidor pidiendo /object_info SOLO de las clases que usa, sube el fotograma, encola el flujo de la plantilla y consulta el trabajo por su prompt_id); su bitacora queda en .editcore/local-ultimo.json. ES REANUDABLE: el trabajo encolado queda guardado en el clip y una llamada posterior lo CONSULTA, jamas lo reenvia — si una llamada devuelve enCurso:true, el video sigue renderizando y debes volver a llamar la misma herramienta con el mismo indice hasta que devuelva ok:true o un error real; NUNCA registres otra autorizacion ni cambies de motor por un enCurso. DOS FUENTES (parametro fuente): \"fotograma\" (default) anima el fotograma anotado del clip con las plantillas Wan (\"wan-i2v-5b\": Wan 2.2 5B, 480p, 24 fps, LENTO en una GTX 1060; \"wan-i2v-14b\": Wan 2.2 14B de doble experto, 16 fps, con resolucion \"720p\" en la config produce 720p; Wan NO genera audio y su movimiento tiende a camara lenta: quedo descartado para planos de accion). \"referencias\" es la ruta de MiniMax H3 (plantilla \"minimax-h3-ref2va\"): los retratos de los personajes que ESTE clip nombra, resueltos contra la biblia por nombre exacto, + la placa de la locacion de este clip (en ese orden) van como referencias directas y el modelo genera el video CON AUDIO NATIVO (voces en espanol y ambiente) en una pasada, a 24 fps y duraciones de 5 a 15 s en su rejilla de cuadros; no necesita fotograma compuesto. DISCIPLINA DE ENTRADAS: si el nombre que el clip usa es ambiguo entre dos versiones de la biblia (p. ej. el clip dice «Javier» y existen «Javier» y «Javier niño»), la herramienta se NIEGA nombrando la ambiguedad — nombra la version completa en el storyboard. El unico dialogo que el modelo dice es el asignado a ESTE clip en el storyboard (campo dialogo del clip); un clip sin lineas asignadas sale SIN dialogo, solo con el ambiente que el clip describe — el dialogo de la toma NO se hereda. Si las lineas asignadas no caben a velocidad natural (~2.4 palabras/s), la duracion se extiende hasta el maximo de 15 s y si aun no cabe la herramienta se niega: jamas aprieta las voces. La plantilla la fija la config del proyecto, no tu: NO la cambies, solo declara el indice del clip, la fuente y el movimiento. Si el servidor ComfyUI no responde, se niega declarandolo (no gasta nada). La compuerta de autorizacion aplica igual, con costo declarado $0, y se consume solo cuando el trabajo ya quedo encolado. Config en .editcore/video-local.json: {baseUrl, workflow, resolucion, modelos:{difusion,texto,vae,difusionAlto,difusionBajo}}; la plantilla del flujo vive en la app y el proyecto puede sobreescribirla en .editcore/workflows/.",
    schema: {
      type: "object",
      properties: {
        indice: { type: "number", description: "Indice del clip en el storyboard, empezando en 0." },
        movimiento: { type: "string", description: "Movimiento y accion del video (opcional: si falta, se deriva del texto del clip; en una llamada de consulta de un trabajo ya encolado se ignora)." },
        duracionSegundos: { type: "number", description: "Duracion del clip local en segundos. Fuente fotograma (Wan): 2 a 6 (default: la del clip o 4). Fuente referencias (MiniMax H3): 5 a 15, ajustada a la rejilla de cuadros del modelo (default: la del clip o 5)." },
        fuente: { type: "string", description: "\"fotograma\" (default): anima el fotograma anotado con Wan. \"referencias\": retratos del plan + placa de locacion directo a MiniMax H3 con audio nativo (requiere la plantilla minimax-h3-ref2va en la config). En una llamada de consulta de un trabajo ya encolado se ignora." },
        esperaSegundos: { type: "number", description: "Cuanto espera esta llamada a que el render termine antes de devolver enCurso (5 a 150, default 90). El trabajo sigue en el servidor aunque la llamada devuelva." },
      },
      required: ["indice"],
    },
    execute: async (toolInput = {}) => {
      try {
        return await ejecutarVideoLocal(root, toolInput);
      } catch (err) {
        return fallo(err);
      }
    },
  });

  return dispatcher;
}

// [PASE DE IDENTIDAD — FUNCION UNICA, 2026-12-03] El cuerpo
// del pase vive UNA sola vez aqui y lo llaman dos caminos:
// la herramienta del chat (estudio_pase_identidad) y el
// boton de la tarjeta del clip (IPC estudio:pase-identidad),
// que lo ejecuta directo, sin agente de por medio. La orden
// de sacarlo del chat vino de los juicios en vivo: el modelo
// unas veces no llamaba la herramienta y otras confundia el
// indice; el boton de la tarjeta no tiene ninguno de esos
// dos modos de fallar y su error se lee en la tarjeta misma.
async function ejecutarPaseIdentidad(root, { indice: indiceCrudo, personaje: personajeCrudo } = {}, opciones = {}) {
  try {
    const indice = Number(indiceCrudo);
    const estado = estudio.leerEstado(root);
    const clips = estado.storyboard?.clips || [];
    const clip = clips[indice];
    if (!clip) return { ok: false, error: `No existe el clip ${indiceCrudo} (hay ${clips.length}).` };
    if (!String(clip.fotograma || "").trim()) {
      return { ok: false, error: `El clip ${indice + 1} aun no tiene fotograma: el pase de identidad se aplica sobre un fotograma compuesto, no crea la escena.` };
    }
    // [PERSONAJE DESDE LA PROCEDENCIA, 2026-12-03] Sin
    // personaje declarado, el pase lo resuelve desde la
    // firma del fotograma (fotogramaRef): los segmentos de
    // la procedencia nombran las fotos que lo componen; la
    // que sea hoja o retrato de UN personaje de la biblia
    // dice quien es. Asi el boton de la tarjeta corre en un
    // clic, sin selector. Con cero o varios candidatos no
    // se adivina: se devuelve el error que pide declararlo.
    let nombrePersonaje = String(personajeCrudo || "").trim();
    let origenPersonaje = "";
    if (!nombrePersonaje) {
      const segmentos = String(clip.fotogramaRef || "").split("|").slice(1).map((s) => path.basename(s.trim())).filter(Boolean);
      const hallados = [];
      for (const seg of segmentos) {
        const p = (estado.biblia || []).find((x) => [x.hoja, x.retrato].some((r) => String(r || "").trim() && path.basename(String(r).trim()) === seg));
        if (p && !hallados.includes(p.nombre)) hallados.push(p.nombre);
      }
      if (hallados.length === 1) {
        nombrePersonaje = hallados[0];
        origenPersonaje = "procedencia";
      } else {
        return { ok: false, error: hallados.length ? `El fotograma trae ${hallados.length} personajes (${hallados.join(", ")}): declara cual recibe el pase.` : "No se pudo saber el personaje desde la procedencia del fotograma: declara el personaje del pase." };
      }
    }
    const res = resolverPersonaje(estado, nombrePersonaje);
    if (!res.personaje) return { ok: false, error: res.error };
    const p = res.personaje;
    const cara = String(p.hoja || p.retrato || "").trim();
    if (!cara) return { ok: false, error: `El personaje «${p.nombre}» no tiene hoja ni retrato registrado: sin su foto no hay identidad que imponer.` };
    for (const ruta of [clip.fotograma, cara]) {
      const abs = path.isAbsolute(ruta) ? ruta : path.join(root, ruta);
      if (!fs.existsSync(abs)) {
        return { ok: false, error: `«${ruta}» no esta en el disco: verifica los activos de la produccion antes del pase. No se gasto nada.` };
      }
    }
    const prompt = [
      `Edit the first image: replace the face and identity of the main subject with the exact face and identity of the person in the second image, so it is recognizably the same person — same facial features, same eyes, same nose, same mouth, same hair.`,
      p.bloque ? `The person in the second image: ${String(p.bloque).trim()}` : "",
      "Keep everything else in the first image exactly the same: the scene, the other people and their faces, the location, the clothes of the main subject, the lighting, the composition and the photorealistic cinematic style. Change only the main subject's face and identity.",
    ].filter(Boolean).join(" ");
    const { aplicarPaseIdentidad } = require("./image-gen");
    // [FASE 3 — COMPUERTA] El pase suelto tambien es el
    // paso «fotograma», verificado justo antes de gastar
    // (despues de validar fotograma, personaje y disco);
    // el que nace dentro de componer ya paso por su
    // compuerta y no se cobra dos veces.
    if (!opciones.desdeComponer) {
      const compuertaPase = estudio.verificarCompuerta(root, { indice, paso: "fotograma" });
      if (!compuertaPase.permitido) return { ok: false, error: compuertaPase.error, cotizacion: compuertaPase.cotizacion };
    }
    const r = await aplicarPaseIdentidad(root, {
      prompt,
      rutas: [clip.fotograma, cara],
      filename: `identidad-clip-${indice + 1}`,
    });
    if (!r.ok) return { ok: false, error: r.message || "El pase de identidad fallo.", ...resumenCorto(root) };
    estudio.guardarFotogramas(root, { [indice]: r.path }, { [indice]: `v2|${path.basename(cara)}|pase-identidad` }, {});
    estudio.limpiarVerificacion(root, indice);
    const salida = {
      ok: true,
      fotograma: r.path,
      personaje: p.nombre,
      modelo: r.model,
      ...resumenCorto(root),
    };
    if (res.resueltoComo) salida.resueltoComo = res.resueltoComo;
    if (origenPersonaje) salida.personajeOrigen = origenPersonaje;
    return salida;
  } catch (err) {
    return fallo(err);
  }
}

// [VIDEO CON BUZZY — FUNCION UNICA, 2026-12-03] El video de
// un clip con Buzzy nace aqui, en codigo determinista, no en
// la improvisacion del modelo: la corrida manual del
// 2026-12-03 descubrio el protocolo real de Buzzy a base de
// fallos (la herramienta nativa generate_video se llama igual
// que la remota y el director tomo la suya; los argumentos
// remotos van en snake_case exacto; la subida es en tres
// pasos con un PUT de bytes entre medias; el modelo se llama
// dreamina-seedance-2-0-* y la imagen ancla el video SOLO si
// va en image_urls). La orden de Luis: el director resuelve
// todo y entrega el proyecto final — el usuario sube la foto
// o el texto y recibe el video; nadie le dicta protocolos.
const http = require("node:http");
const https = require("node:https");

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Desenvuelve la respuesta de una herramienta MCP remota:
// sobre JSON-RPC -> result -> content[{type:"text", text}] y
// el texto suele ser JSON. Devuelve el objeto parseado, o
// { _texto } si el texto no era JSON.
function desenvolverMcp(resultado) {
  let r = resultado;
  if (r && typeof r === "object" && r.result && typeof r.result === "object" && (r.result.content || r.result.tools || r.result.isError !== undefined)) {
    r = r.result;
  }
  if (r && typeof r === "object" && r.structuredContent && typeof r.structuredContent === "object") {
    return r.structuredContent;
  }
  if (r && typeof r === "object" && Array.isArray(r.content)) {
    const textos = r.content.filter((c) => c && c.type === "text" && typeof c.text === "string").map((c) => c.text);
    for (const t of textos) {
      try {
        const parsed = JSON.parse(t);
        if (parsed && typeof parsed === "object") return parsed;
      } catch { /* seguir con el siguiente texto */ }
    }
    return { _texto: textos.join("\n"), _esError: r.isError === true };
  }
  if (r && typeof r === "object") return r;
  return { _texto: String(r ?? "") };
}

function buscarClave(obj, regex, predicado, profundidad = 0) {
  if (!obj || typeof obj !== "object" || profundidad > 6) return undefined;
  for (const [clave, valor] of Object.entries(obj)) {
    if (regex.test(clave) && (!predicado || predicado(valor))) return valor;
  }
  for (const valor of Object.values(obj)) {
    const hallado = buscarClave(valor, regex, predicado, profundidad + 1);
    if (hallado !== undefined) return hallado;
  }
  return undefined;
}

function recolectarUrls(obj, salida = [], profundidad = 0) {
  if (!obj || typeof obj !== "object" || profundidad > 6) return salida;
  for (const [clave, valor] of Object.entries(obj)) {
    if (typeof valor === "string" && /^https?:\/\//i.test(valor)) salida.push({ clave, url: valor });
    else if (valor && typeof valor === "object") recolectarUrls(valor, salida, profundidad + 1);
  }
  return salida;
}

async function invocarBuzzy(root, tool, args) {
  const { invokeTool } = require("./mcp-bridge");
  const r = await invokeTool(root, { serverId: "buzzy", tool, arguments: args }, {});
  if (!r || r.ok !== true) {
    throw new Error(`Buzzy no completo ${tool}: ${(r && (r.message || r.error)) || "sin respuesta"}`);
  }
  const datos = desenvolverMcp(r.result);
  if (datos && datos._esError) {
    throw new Error(`Buzzy rechazo ${tool}: ${String(datos._texto || "").slice(0, 300)}`);
  }
  return datos;
}

// La subida de los bytes va con curl y con LAS CABECERAS
// QUE LA FIRMA CUBRE. El contrato venia escrito en el campo
// instructions de la propia respuesta de upload_file (leido
// crudo el 2026-12-03): curl -X PUT -H 'If-None-Match: *'
// -H 'Content-Type: <el del item>' --upload-file <archivo>.
// Sin esas dos cabeceras la firma no valida y R2 devuelve
// 403 — asi murieron las corridas en vivo: el PUT nativo y el
// curl pelon mandaban otra cosa. Con el Content-Type
// equivocado, ademas, el objeto queda inservible como imagen
// o video en Buzzy. Sin curl en el sistema, se cae al PUT
// nativo con las mismas cabeceras como ultimo recurso.
function putArchivo(url, absPath, contentType) {
  const { spawn } = require("node:child_process");
  let host = "";
  try { host = new URL(url).host; } catch { /* el error lo da curl */ }
  const bin = process.platform === "win32" ? "curl.exe" : "curl";
  const nulo = process.platform === "win32" ? "NUL" : "/dev/null";
  const args = ["-s", "-o", nulo, "-w", "%{http_code}", "--max-time", "120", "-X", "PUT",
    "-H", "If-None-Match: *", "-H", `Content-Type: ${contentType}`, "--upload-file", absPath, url];
  return new Promise((resolve, reject) => {
    const hijo = spawn(bin, args, { windowsHide: true });
    let salida = "";
    let errorSalida = "";
    hijo.stdout.on("data", (c) => { salida += c; });
    hijo.stderr.on("data", (c) => { errorSalida += c; });
    hijo.on("error", (err) => {
      if (err && err.code === "ENOENT") { putArchivoNativo(url, absPath, contentType).then(resolve, reject); return; }
      reject(err);
    });
    hijo.on("close", (code) => {
      const http = Number(String(salida).trim().slice(-3));
      if (http >= 200 && http < 300) resolve();
      else reject(new Error(`La subida a Buzzy devolvio HTTP ${http || code} en ${host}: ${String(errorSalida).slice(0, 200)}`));
    });
  });
}

function putArchivoNativo(url, absPath, contentType) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(url); } catch { reject(new Error("La URL prefirmada de Buzzy no es valida.")); return; }
    const size = fs.statSync(absPath).size;
    const client = parsed.protocol === "https:" ? https : http;
    const req = client.request({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: `${parsed.pathname || "/"}${parsed.search || ""}`,
      method: "PUT",
      headers: { "Content-Length": String(size), "Content-Type": contentType, "If-None-Match": "*" },
      timeout: 120_000,
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve();
        else reject(new Error(`La subida a Buzzy devolvio HTTP ${res.statusCode} en ${parsed.host}: ${Buffer.concat(chunks).toString("utf8").slice(0, 200)}`));
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("La subida a Buzzy agoto el tiempo.")); });
    fs.createReadStream(absPath).on("error", reject).pipe(req);
  });
}

function descargarArchivo(url, absDestino, saltos = 0) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(url); } catch { reject(new Error("La URL del video de Buzzy no es valida.")); return; }
    const client = parsed.protocol === "https:" ? https : http;
    const req = client.request({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: `${parsed.pathname || "/"}${parsed.search || ""}`,
      method: "GET",
      timeout: 300_000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (saltos >= 5) { reject(new Error("Demasiadas redirecciones bajando el video de Buzzy.")); return; }
        resolve(descargarArchivo(res.headers.location, absDestino, saltos + 1));
        return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`La descarga del video devolvio HTTP ${res.statusCode}.`));
        return;
      }
      const out = fs.createWriteStream(absDestino);
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve()));
      out.on("error", reject);
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("La descarga del video agoto el tiempo.")); });
    req.end();
  });
}

// Elige el modelo de video de Buzzy desde la respuesta de
// list_model: Seedance 2.0 (Dreamina) por defecto — es el
// probado en vivo el 2026-12-03 — y copia resolucion, formato
// y duracion DESDE la entrada del modelo, nunca inventados.
// Si list_model no se puede interpretar, cae al contrato
// verificado en vivo ese mismo dia.
// Devuelve los CANDIDATOS de modelo en orden de prueba. El
// catalogo dice lo que el modelo soporta, no lo que el PLAN
// de la cuenta permite: el 2026-12-03 el modelo completo
// (dreamina-seedance-2-0-260128) fue rechazado ANTES de
// enviarse porque su 720p no esta en el plan de Luis, sin
// costo ("Nothing was generated and no credits were used"),
// mientras el fast — probado en vivo con esta misma imagen —
// si genero. Por eso el orden es: fast, mini, completo, y la
// herramienta cae al siguiente candidato SOLO ante ese
// rechazo previo sin costo; cualquier otro fallo se reporta
// con su motivo y no se reintenta.
function candidatosModelosBuzzy(datosLista, { formato, calidad, duracionDeseada, modo, preferir }) {
  let modelos = [];
  const buscarArreglo = (o, prof = 0) => {
    if (!o || typeof o !== "object" || prof > 5 || modelos.length) return;
    if (Array.isArray(o)) {
      if (o.length && o.every((x) => x && typeof x === "object" && typeof x.id === "string")) { modelos = o; return; }
      for (const x of o) buscarArreglo(x, prof + 1);
      return;
    }
    for (const v of Object.values(o)) buscarArreglo(v, prof + 1);
  };
  buscarArreglo(datosLista);
  const deVideo = modelos.filter((m) => !Array.isArray(m.output_modalities) || m.output_modalities.includes("video"));
  // Con un modelo preferido declarado (p. ej. la muestra de
  // dialogo con "Seedance 2.5"), los candidatos son SOLO los
  // que coinciden: una muestra no debe caer en silencio a
  // otra familia de modelos. La comparacion ignora espacios,
  // guiones y mayusculas ("seedance-2-5" casa con el id real
  // del catalogo, "Seedance 2.5").
  if (preferir) {
    const normal = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
    const aguja = normal(preferir);
    const coinciden = deVideo.filter((m) => normal(m.id).includes(aguja));
    if (!coinciden.length) return [];
    return coinciden.slice(0, 3).map((base) => resolverValoresModelo(base, { formato, calidad, duracionDeseada, modo }));
  }
  const preferidos = ["dreamina-seedance-2-0-fast-260128", "dreamina-seedance-2-0-mini-260615", "dreamina-seedance-2-0-260128"];
  const ordenados = [];
  for (const id of preferidos) {
    const m = deVideo.find((x) => x.id === id);
    if (m && !ordenados.includes(m)) ordenados.push(m);
  }
  for (const m of deVideo) {
    if (/seedance-2-0/i.test(m.id) && !ordenados.includes(m)) ordenados.push(m);
  }
  if (!ordenados.length && deVideo.length) ordenados.push(deVideo[0]);
  if (!ordenados.length) ordenados.push({ id: "dreamina-seedance-2-0-fast-260128" });
  return ordenados.slice(0, 3).map((base) => resolverValoresModelo(base, { formato, calidad, duracionDeseada, modo }));
}

// Resolucion, formato y duracion de UN modelo del catalogo
// contra lo que el proyecto pide. Duracion por la regla de
// Luis: "maxima" = la mayor que el modelo permita (escenas
// con peso, para escoger los mejores segundos en edicion);
// "corta" = la menor util (tomas de apoyo). Sin modo, manda
// la duracion pedida.
function resolverValoresModelo(base, { formato, calidad, duracionDeseada, modo }) {
  const resoluciones = Array.isArray(base.resolutions) ? base.resolutions : [];
  const ratios = Array.isArray(base.aspect_ratios) ? base.aspect_ratios : [];
  const duraciones = (Array.isArray(base.durations) ? base.durations : []).map(Number).filter(Number.isFinite);
  const resolucion = resoluciones.includes(calidad) ? calidad : (resoluciones.includes("720p") ? "720p" : (resoluciones[0] || "720p"));
  const ratio = ratios.includes(formato) ? formato : (ratios[0] || formato);
  let duracion = null;
  if (duraciones.length && modo === "maxima") duracion = Math.max(...duraciones);
  else if (duraciones.length && modo === "corta") {
    const utiles = duraciones.filter((d) => d >= 5);
    duracion = utiles.length ? Math.min(...utiles) : Math.min(...duraciones);
  } else if (duraciones.includes(duracionDeseada)) duracion = duracionDeseada;
  else if (duraciones.length && Number.isFinite(duracionDeseada)) {
    duracion = duraciones.reduce((mejor, d) => (Math.abs(d - duracionDeseada) < Math.abs(mejor - duracionDeseada) ? d : mejor), duraciones[0]);
  }
  if (duracion == null) duracion = Number.isFinite(duracionDeseada) ? duracionDeseada : 5;
  return { id: base.id, resolucion, ratio, duracion };
}

// [CONTRATO REAL DE BUZZY — PLANO 4, 2026-12-05] El
// metodo que SI produjo los planos de Violeta en Buzzy:
// sin fotograma compuesto; los retratos de los presentes
// y la placa van como image_urls (referencias, no primer
// fotograma) y el video anterior como video_urls. El
// prompt sigue su estructura exacta: estilo y lugar ->
// identificacion de cada imagen (<<<image_N>>>) ->
// funcion del video anterior -> encuadre y accion ->
// dialogo verbatim y sonido. Buzzy mismo advirtio que el
// contrato no garantiza que el modelo respete todas las
// referencias: la revision posterior sigue mandando.
function construirPromptVideoReferencias({ clip, plan, hayVideoPrevio, movimiento }) {
  const partes = [];
  const loc = (plan && plan.referencias && plan.referencias.locacion) || null;
  const personajes = (plan && plan.referencias && plan.referencias.personajes) || [];
  partes.push(`Drama cinematografico realista${loc && loc.nombre ? ` en ${loc.nombre}` : ""}`);
  personajes.forEach((p, i) => partes.push(`<<<image_${i + 1}>>> es ${p.nombre}: conservar la identidad segun su fotografia, adaptando sus posturas a la accion`));
  if (loc) partes.push(`<<<image_${personajes.length + 1}>>> es la locacion`);
  if (hayVideoPrevio) partes.push("<<<video_1>>> es el plano anterior, unicamente como referencia visual de continuidad de ropa, luz y lugar, no de audio");
  const accion = String(movimiento || (plan && plan.accion) || (clip && clip.descripcion) || "").trim();
  if (accion) partes.push(`Accion: ${accion}`);
  const presentes = personajes.map((p) => p.nombre);
  if (presentes.length) partes.push(`Solo aparece: ${presentes.join(", ")}`);
  const lineas = Array.isArray(plan && plan.dialogo) ? plan.dialogo : [];
  const conTexto = lineas.filter((l) => l && String(l.linea || "").trim());
  if (conTexto.length) {
    partes.push("Genera audio audible en espanol mexicano, con voces distintas y naturales, pronunciacion clara y labios sincronizados con cada hablante");
    for (const l of conTexto) partes.push(`${l.personaje || "Voz"} dice: «${String(l.linea).trim()}»`);
    partes.push("Incluir ambiente suave del lugar. No background music");
  } else {
    partes.push("Sin dialogo: solo ambiente suave del lugar. No background music");
  }
  return partes.join(". ");
}

// [RESOLUCION ESTRICTA DE REFERENCIAS DEL CLIP, 2026-12-07]
// La disciplina que el primer clip H3 en vivo violo: el plan
// de la Fase 2 empareja personajes por SUBCADENA contra el
// texto del clip («Javier» casa dentro de «Javier niño») y
// viajaron las DOS versiones, con el adulto primero — el
// modelo lo puso de protagonista en un plano del niño. Aqui
// las referencias de ESTE clip se resuelven de nuevo, contra
// la biblia, con nombre exacto normalizado por TOKENS:
// - El texto del clip (prompt + descripcion) se tokeniza
//   (minusculas, sin acentos, sin puntuacion) y cada nombre
//   de la biblia/locaciones se busca como secuencia contigua
//   de tokens; en cada posicion manda la coincidencia MAS
//   LARGA («Javier niño» consume sus dos tokens y «Javier»
//   no se cuenta otra vez dentro).
// - Si el nombre encontrado es PREFIJO PROPIO de otra
//   version de la biblia (el clip dice «Javier» y existen
//   «Javier» y «Javier niño»), la mencion es AMBIGUA: se
//   devuelve error nombrando las versiones — jamas se
//   elige una en silencio.
// - Solo viajan los personajes PRESENTES en este clip, en
//   orden de mencion; la locacion es la primera mencionada
//   en el texto del clip, con la misma regla de tokens.
function normTokensRef(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
}

function mencionesPorTokens(texto, entradas, cubiertos) {
  const tokens = normTokensRef(texto);
  const candidatas = (entradas || [])
    .map((entrada) => ({ entrada, toks: normTokensRef(entrada && entrada.nombre) }))
    .filter((c) => c.toks.length);
  const menciones = [];
  const tramos = [];
  const yaMencionadas = new Set();
  let i = 0;
  while (i < tokens.length) {
    let mejor = null;
    for (const c of candidatas) {
      if (c.toks.length > tokens.length - i) continue;
      // Un tramo ya cubierto (p. ej. el nombre de la
      // locacion) no nombra a nadie mas: «Javier» dentro de
      // «Calle casa de Javier» es el lugar, no el personaje.
      if (cubiertos && c.toks.some((_, k) => cubiertos.has(i + k))) continue;
      let casa = true;
      for (let k = 0; k < c.toks.length; k++) if (tokens[i + k] !== c.toks[k]) { casa = false; break; }
      if (casa && (!mejor || c.toks.length > mejor.toks.length)) mejor = c;
    }
    if (mejor) {
      // «tramos» guarda TODAS las ocurrencias (la cobertura
      // las necesita); «menciones» solo la primera de cada
      // entrada, en orden de aparicion.
      tramos.push({ entrada: mejor.entrada, toks: mejor.toks, posicion: i });
      if (!yaMencionadas.has(mejor.entrada)) { yaMencionadas.add(mejor.entrada); menciones.push({ entrada: mejor.entrada, toks: mejor.toks, posicion: i }); }
      i += mejor.toks.length;
    } else i += 1;
  }
  return { menciones, tramos };
}

function resolverReferenciasClip(estado, clip) {
  const texto = `${(clip && clip.prompt) || ""}\n${(clip && clip.descripcion) || ""}`;
  const biblia = Array.isArray(estado && estado.biblia) ? estado.biblia : [];
  // La locacion se resuelve PRIMERO y sus tokens quedan
  // cubiertos: un nombre de personaje dentro del nombre
  // del lugar («Calle casa de Javier») no cuenta como
  // mencion del personaje.
  const locScan = mencionesPorTokens(texto, Array.isArray(estado && estado.locaciones) ? estado.locaciones : []);
  const cubiertos = new Set();
  for (const m of locScan.tramos) for (let k = 0; k < m.toks.length; k++) cubiertos.add(m.posicion + k);
  const menciones = mencionesPorTokens(texto, biblia, cubiertos).menciones;
  for (const m of menciones) {
    const rivales = biblia.filter((p) => {
      if (!p || p === m.entrada) return false;
      const t = normTokensRef(p.nombre);
      return t.length > m.toks.length && m.toks.every((tok, k) => t[k] === tok);
    });
    if (rivales.length) {
      return { error: `El clip nombra «${m.entrada.nombre}» pero la biblia tambien tiene ${rivales.map((r) => `«${r.nombre}»`).join(", ")}: no se sabe cual version va en este plano y no se elige en silencio. Nombra la version completa en el storyboard (p. ej. «${rivales[0].nombre}») y vuelve a intentarlo. No se gasto nada.` };
    }
  }
  const personajes = menciones.map((m) => ({
    nombre: m.entrada.nombre,
    referencia: String(m.entrada.retrato || m.entrada.hoja || ""),
  }));
  const loc = locScan.menciones.length ? locScan.menciones[0].entrada : null;
  return {
    personajes,
    locacion: loc ? { nombre: loc.nombre, referencia: String(loc.referencia || "") } : null,
  };
}

// [PROMPT H3 LOCAL, 2026-12-07] El mismo contrato de
// referencias que produjo los planos buenos de Violeta en
// Buzzy (MiniMax-H3), traducido a las etiquetas del nodo
// local MiniMaxH3ReferenceToVideo: las referencias se nombran
// <Picture N> en el orden en que van conectadas (retratos de
// los presentes primero, la placa de locacion al final), la
// accion es UNA y el dialogo ASIGNADO AL CLIP va verbatim
// con su direccion de audio — el H3 genera el audio nativo
// (voces y ambiente) en la misma pasada que el video.
// [INTENCION DEL MOMENTO, 2026-12-07] La acotacion
// escenica del momento («en tono de burla», «enojado»,
// «en tono de mitote e intriga») dirige la interpretacion
// de la voz. El extractor vive en estudio-video.js
// (extraerIntencion), junto al plan que la cruza con el
// momento anterior; esta es solo la puerta de entrada
// historica — una sola copia, sin gemelos.
function intencionDelMomento(texto) {
  return estudio.extraerIntencion(texto);
}

function construirPromptVideoH3({ clip, plan, movimiento }) {
  const partes = [];
  const loc = (plan && plan.referencias && plan.referencias.locacion) || null;
  const personajes = (plan && plan.referencias && plan.referencias.personajes) || [];
  // [MOVIMIENTO NATURAL — REGLA DE LUIS, 2026-12-07] La
  // direccion de movimiento pide el paso real de la accion
  // escrita, sin carreras ni gestos exagerados que el
  // momento no trae: un prompt que mando a correr a los
  // ninos produjo el ultimo clip «acarreado».
  partes.push(`Photorealistic live-action cinematic drama${loc && loc.nombre ? ` set in ${loc.nombre}` : ""}, with natural real-time movement at the exact pace of the written action, and no hurried or exaggerated motion added`);
  personajes.forEach((p, i) => partes.push(`<Picture ${i + 1}> is ${p.nombre}: keep this exact identity and face, adapting posture and expression to the action`));
  if (loc) partes.push(`<Picture ${personajes.length + 1}> is the location: keep its architecture, layout and light`);
  // [LOOK — SKILL CINE-COLOR-LOOK, 2026-12-07] La carta
  // de look del plan (la del proyecto o la neutra por
  // defecto, declarada en el propio plan) viaja como
  // bloque de estilo: es el freno contra la deriva visual
  // de cientos de clips generados por separado.
  const lookPlan = plan && typeof plan.look === "string" ? plan.look.trim() : "";
  if (lookPlan) partes.push(`Visual look: ${lookPlan}`);
  const accion = String(movimiento || (plan && plan.accion) || (clip && clip.descripcion) || "").trim();
  if (accion) partes.push(`Action: ${accion}`);
  const presentes = personajes.map((p) => p.nombre);
  if (presentes.length) partes.push(`Only these people appear: ${presentes.join(", ")}. No extra people, no collage, no split panels, no text`);
  // [ACTUACION — SKILL CINE-ACTUACION, 2026-12-07] El
  // gesto clave y el registro del plan dirigen el CUERPO
  // (la intencion, abajo, dirige la VOZ): actuacion
  // natural y contenida, al paso real, con el gesto
  // escrito del momento. Planes viejos sin los campos se
  // derivan del texto del propio momento, como la
  // intencion.
  let gestoClavePlan = plan && typeof plan.gestoClave === "string" ? plan.gestoClave.trim() : "";
  let registroPlan = plan && typeof plan.registro === "string" ? plan.registro.trim() : "";
  if (plan && plan.gestoClave === undefined && plan.registro === undefined) {
    const textoBase = `${(clip && clip.descripcion) || ""} ${(plan && plan.accion) || ""}`;
    gestoClavePlan = estudio.extraerGestoClave(textoBase);
    registroPlan = estudio.extraerRegistro(textoBase, intencionDelMomento(textoBase));
  }
  if (gestoClavePlan || registroPlan) {
    partes.push(`Acting: natural, contained performance at the real pace of the moment, never exaggerated or posed${registroPlan ? `; register: ${registroPlan}` : ""}${gestoClavePlan ? `; key gesture: ${gestoClavePlan}` : ""}`);
  }
  // [ESCENAS SENSIBLES — SKILL CINE-ESCENAS-SENSIBLES,
  // 2026-12-07] El tratamiento declarado en el plan
  // manda: sugerido se filma por implicacion y elidido no
  // aparece en ninguna imagen. Un plan viejo con modo
  // IMPLICACION y sin campo tratamiento se lee como
  // sugerido, como siempre se trato.
  let tratamientoPlan = plan && typeof plan.tratamiento === "string" ? plan.tratamiento.trim().toLowerCase() : "";
  if (!tratamientoPlan && plan && plan.modo === "IMPLICACION") tratamientoPlan = "sugerido";
  if (tratamientoPlan === "elidido") {
    partes.push("Sensitive situation, elided entirely: the event is not depicted in any image — only the before and the after are shown; the cut and the passing of time carry what happened, and nothing of the act is shown");
  } else if (tratamientoPlan === "sugerido") {
    partes.push("Sensitive situation, treated strictly by implication: it is suggested, never shown — the camera stays on faces, the closing door, objects and sound, and the act itself is never depicted");
  }
  // [DISCIPLINA DE DIALOGO, 2026-12-07] El H3 dice SOLO
  // las lineas asignadas a ESTE clip (plan.dialogoClip).
  // plan.dialogo es el de la TOMA completa (Fase 2) y NO
  // se hereda: el primer clip en vivo metio en un plano de
  // juego sin dialogo las lineas de otro plano de la toma.
  const lineas = Array.isArray(plan && plan.dialogoClip) ? plan.dialogoClip : [];
  const conTexto = lineas.filter((l) => l && String(l.linea || "").trim());
  if (conTexto.length) {
    // [VOZ HUMANA — REGLA DE LUIS, 2026-12-07] La voz se
    // dirige como actuacion, no como lectura robotica: a
    // velocidad natural de conversacion, con las pausas
    // que la puntuacion del texto marca (la linea viaja
    // verbatim, con sus comas intactas) y con la intencion
    // que la acotacion del momento declara, si la trae.
    // [INTEGRACION DE ESPECIALISTAS, 2026-12-07] La
    // intencion llega YA CRUZADA en el plan
    // (plan.intencion, construida en construirPlanClip):
    // la del momento o la heredada del momento silencioso
    // anterior, con su origen declarado. Si el plan no la
    // trae (planes viejos o armados a mano), se extrae del
    // texto del propio momento, como antes.
    let intencion = "";
    let intencionHeredada = false;
    if (plan && String(plan.intencion || "").trim()) {
      intencion = String(plan.intencion).trim();
      intencionHeredada = /heredada/i.test(String(plan.intencionOrigen || ""));
    } else {
      intencion = intencionDelMomento(`${(clip && clip.descripcion) || ""} ${(plan && plan.accion) || ""}`);
    }
    partes.push(`Generate audible audio in Mexican Spanish with distinct natural HUMAN voices, never robotic: every line is spoken at a natural conversational pace, with natural pauses where the written text has commas, clear pronunciation and lips synchronized with each speaker${intencion ? (intencionHeredada ? `, performing with the intention of the moment (carried from the previous moment): ${intencion}` : `, performing with the intention of the moment: ${intencion}`) : ""}`);
    for (const l of conTexto) partes.push(`${l.personaje || "Voice"} says: "${String(l.linea).trim()}"`);
    partes.push("Include soft ambient sound of the location. No background music");
  } else {
    // Sin dialogo asignado: el prompt declara «No dialogue»
    // y el ambiente QUE EL CLIP DESCRIBE, nunca lineas
    // heredadas. plan.sonido puede ser la nota de 3 datos
    // de un momento de desglose ({ambiente, evento,
    // musica, razonMusica}: al prompt viajan el ambiente y
    // el evento sonoro) o la cadena legada de siempre.
    const s = plan && plan.sonido;
    const ambiente = typeof s === "string"
      ? s.trim()
      : (s && typeof s === "object" ? [s.ambiente, s.evento].filter((x) => String(x || "").trim()).join("; ") : "");
    partes.push(ambiente
      ? `No dialogue: ambient sound of the scene only — ${ambiente}. No background music`
      : "No dialogue: only soft ambient sound of the location, natural sounds of the action. No background music");
  }
  return partes.join(". ");
}

// [REJILLA DE CUADROS DEL H3] El nodo MiniMaxH3ReferenceTo
// Video cuantiza length en pasos de 17 desde 5 (5 + 17k) a
// 24 fps, y su rango ENTRENADO es 124-362 cuadros
// (5.17-15.08 s): la duracion pedida se ajusta a esa rejilla
// y a ese rango, nunca fuera.
function framesH3(segundos) {
  const s = Math.max(5, Math.min(15, Number(segundos) || 5));
  const bruto = Math.round(s * 24);
  const k = Math.round((bruto - 5) / 17);
  return Math.max(124, Math.min(362, 5 + 17 * k));
}

async function ejecutarVideoBuzzyInterno(root, { indice: indiceCrudo, movimiento, alcance: alcanceCrudo, duracionSegundos: duracionCruda, modelo: modeloCrudo, fuente: fuenteCruda } = {}, opciones = {}) {
  const indice = Number(indiceCrudo);
  const estado = estudio.leerEstado(root);
  const clips = estado.storyboard?.clips || [];
  const clip = clips[indice];
  if (!clip) return { ok: false, error: `No existe el clip ${indiceCrudo} (hay ${clips.length}).` };
  // [FUENTE DEL VIDEO, 2026-12-05] «fotograma» (default):
  // el video nace del fotograma compuesto anotado.
  // «referencias»: el contrato real de Buzzy — retratos
  // de los presentes + placa como referencias y el
  // video anterior como referencia de continuidad, sin
  // fotograma compuesto de por medio.
  const fuente = String(fuenteCruda || opciones.fuente || "fotograma").toLowerCase() === "referencias" ? "referencias" : "fotograma";
  let absFoto = "";
  let bytes = 0;
  let rutasReferencias = [];
  let planReferencias = null;
  let rutaVideoPrevio = "";
  if (fuente === "referencias") {
    planReferencias = clip.plan || estudio.construirPlanClip(root, estado, indice);
    const refs = (planReferencias && planReferencias.referencias) || { personajes: [], locacion: null };
    // [FORMA REAL DEL PLAN] construirPlanClip guarda la
    // ruta en «referencia», no en «archivo»: la primera
    // corrida en vivo se nego diciendo que el retrato no
    // estaba en el disco cuando el campo leido ni
    // existia. Se acepta «archivo» solo como respaldo.
    const rutaDe = (x) => String((x && (x.referencia || x.archivo)) || "");
    for (const p of refs.personajes || []) {
      if (!rutaDe(p) || estudio.estadoEnDisco(root, rutaDe(p)) !== "ok") {
        return { ok: false, error: `El retrato de «${p.nombre}» no esta en el disco: sin el no hay identidad que referenciar. No se gasto nada.` };
      }
      rutasReferencias.push(rutaDe(p));
    }
    if (refs.locacion && rutaDe(refs.locacion)) {
      if (estudio.estadoEnDisco(root, rutaDe(refs.locacion)) !== "ok") {
        return { ok: false, error: `La placa de la locacion «${refs.locacion.nombre}» no esta en el disco. No se gasto nada.` };
      }
      rutasReferencias.push(rutaDe(refs.locacion));
    }
    if (!rutasReferencias.length) {
      return { ok: false, error: "El plan del clip no trae referencias (ni personajes ni locacion): no hay nada que enviar como referencia. No se gasto nada." };
    }
    const previo = indice > 0 ? clips[indice - 1] : null;
    if (previo && String(previo.video || "").trim() && estudio.estadoEnDisco(root, previo.video) === "ok") rutaVideoPrevio = previo.video;
  } else {
    if (!String(clip.fotograma || "").trim()) {
      return { ok: false, error: `El clip ${indice + 1} aun no tiene fotograma: el video nace del fotograma anotado (componlo primero con estudio_componer_fotograma). No se gasto nada.` };
    }
    absFoto = path.isAbsolute(clip.fotograma) ? clip.fotograma : path.join(root, clip.fotograma);
    if (!fs.existsSync(absFoto)) {
      return { ok: false, error: `El fotograma del clip ${indice + 1} («${clip.fotograma}») no esta en el disco: verifica los activos antes de generar. No se gasto nada.` };
    }
    bytes = fs.statSync(absFoto).size;
  }
  const ajustes = estado.ajustes || {};
  const formato = ["16:9", "9:16", "1:1"].includes(ajustes.formato) ? ajustes.formato : "9:16";
  const calidad = String(ajustes.calidad || "720p");
  // Regla de duracion de Luis: escena principal = la mayor
  // duracion que el modelo permita; toma de apoyo = corta.
  // Una duracion explicita en la llamada manda sobre ambas.
  const alcance = String(alcanceCrudo || opciones.alcance || "principal").toLowerCase();
  const duracionExplicita = Number(duracionCruda || opciones.duracionSegundos);
  const modoDuracion = Number.isFinite(duracionExplicita) && duracionExplicita > 0 ? null : (alcance === "apoyo" ? "corta" : "maxima");
  const duracionDeseada = Number.isFinite(duracionExplicita) && duracionExplicita > 0 ? duracionExplicita : (Number(clip.duracion) || Number(ajustes.duracion) || 5);
  const bitacora = opciones._bitacora || null;
  const paso = (nombre, datos = {}) => {
    if (!bitacora) return;
    bitacora.pasos.push({ t: new Date().toISOString(), paso: nombre, ...datos });
    guardarBitacora(root, bitacora);
  };
  if (fuente === "referencias") paso("referencias", { archivos: rutasReferencias, ...(rutaVideoPrevio ? { videoPrevio: rutaVideoPrevio } : {}) });
  else paso("fotograma", { ruta: clip.fotograma, bytes });

  // [FASE 3 — COMPUERTA] Antes de subir nada a Buzzy: sin
  // autorizacion vigente para este clip y el paso «video»,
  // la generacion se niega con la cotizacion a la vista.
  const compuerta = estudio.verificarCompuerta(root, { indice, paso: "video" });
  if (!compuerta.permitido) return { ok: false, error: compuerta.error, cotizacion: compuerta.cotizacion };
  paso("compuerta", { modo: compuerta.modo });

  // 1) Subida en tres pasos: URL prefirmada, PUT, confirmacion.
  // El contrato REAL de upload_file (leido en vivo el
  // 2026-12-03) es: { file_name, content_type, expires_in_seconds,
  // method: "PUT", url: <CDN res-prod.../file-service/...>,
  // upload_url: <prefirmada R2> }. Se busca por esos nombres
  // exactos, comparando las URLs por su texto (no por objeto);
  // si Buzzy cambia la forma, el error declara las claves que
  // llegaron, para diagnosticar sin adivinar.
  const subirUno = async (absRuta) => {
    const tam = fs.statSync(absRuta).size;
    const subida = await invocarBuzzy(root, "upload_file", {
      filename: path.basename(absRuta),
      content_length: tam,
    });
    const urls = recolectarUrls(subida);
    const porClave = (nombre) => urls.find((u) => u.clave === nombre);
    const cdn = porClave("url") || urls.find((u) => /file-service/i.test(u.url));
    const destinoPut = porClave("upload_url")
      || urls.find((u) => /upload|presign/i.test(u.clave) && (!cdn || u.url !== cdn.url))
      || urls.find((u) => !cdn || u.url !== cdn.url);
    if (!cdn || !destinoPut) {
      return { error: `Buzzy no devolvio las URLs de subida esperadas (claves recibidas: ${Object.keys(subida || {}).join(", ") || "ninguna"}): no se puede continuar sin adivinar el contrato.`, respuestaSubida: subida };
    }
    const tipoContenido = buscarClave(subida, /^content_?type$/i, (v) => typeof v === "string" && v.includes("/"))
      || ({ ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4" }[path.extname(absRuta).toLowerCase()] || "application/octet-stream");
    paso("upload_file", { claves: Object.keys(subida || {}), cdn: cdn.url, destinoPut: destinoPut.url.split("?")[0], contentType: tipoContenido });
    await putArchivo(destinoPut.url, absRuta, tipoContenido);
    paso("put", { ok: true });
    await invocarBuzzy(root, "confirm_file_upload", { url: cdn.url });
    paso("confirm_file_upload", { ok: true });
    return { cdnUrl: cdn.url };
  };
  let imageUrls = [];
  let videoUrls = [];
  if (fuente === "referencias") {
    for (const rel of rutasReferencias) {
      const abs = path.isAbsolute(rel) ? rel : path.join(root, rel);
      const s = await subirUno(abs);
      if (s.error) return { ok: false, error: s.error, respuestaSubida: s.respuestaSubida };
      imageUrls.push(s.cdnUrl);
    }
    if (rutaVideoPrevio) {
      const absPrev = path.isAbsolute(rutaVideoPrevio) ? rutaVideoPrevio : path.join(root, rutaVideoPrevio);
      const s = await subirUno(absPrev);
      if (s.error) return { ok: false, error: s.error, respuestaSubida: s.respuestaSubida };
      videoUrls.push(s.cdnUrl);
    }
  } else {
    const s = await subirUno(absFoto);
    if (s.error) return { ok: false, error: s.error, respuestaSubida: s.respuestaSubida };
    imageUrls = [s.cdnUrl];
  }

  // 2) Modelos candidatos desde el catalogo real.
  const lista = await invocarBuzzy(root, "list_model", {});
  const preferir = String(modeloCrudo || opciones.modelo || (fuente === "referencias" ? "MiniMax-H3" : "")).trim();
  const candidatos = candidatosModelosBuzzy(lista, { formato, calidad, duracionDeseada, modo: modoDuracion, preferir: preferir || undefined });
  paso("list_model", { candidatos: candidatos.map((c) => c.id) });
  if (preferir && !candidatos.length) {
    return { ok: false, error: `El catalogo de Buzzy no trae ningun modelo de video que coincida con «${preferir}»: la generacion no se intento con otro modelo y no se gasto nada.` };
  }

  // 3) Generacion con el fotograma como imagen de referencia.
  // Si Buzzy rechaza la tarea ANTES de enviarla porque el
  // modelo o la resolucion no estan en el plan (sin costo,
  // declarado por el propio Buzzy), se cae al siguiente
  // candidato; cualquier otro fallo se reporta con su motivo
  // y no se reintenta. El sondeo nunca reenvia la generacion:
  // eso cobraria dos veces.
  const textoClip = String(clip.descripcion || clip.texto || clip.accion || "").trim();
  const prompt = fuente === "referencias"
    ? construirPromptVideoReferencias({ clip, plan: planReferencias, hayVideoPrevio: videoUrls.length > 0, movimiento })
    : [
      String(movimiento || "").trim() || textoClip,
      "Animate the reference image as the opening frame of the shot: keep the exact same characters, faces, wardrobe, location, lighting and composition; natural, subtle, photorealistic cinematic motion.",
    ].filter(Boolean).join(" ");
  const intervalo = Number(opciones.intervaloMs) || 15_000;
  const maxEspera = Number(opciones.maxEsperaMs) || 12 * 60_000;
  const extraerMotivo = (tarea) => {
    const r = buscarClave(tarea, /^reason$/i, (v) => typeof v === "string" && v.trim().length > 3);
    if (r) return String(r).slice(0, 600);
    const fr = buscarClave(tarea, /^failed_reasons$/i, (v) => Array.isArray(v) && v.length > 0);
    if (fr) return String(fr[0]).slice(0, 600);
    const e = buscarClave(tarea, /error|message/i, (v) => typeof v === "string" && v.trim().length > 3);
    return e ? String(e).slice(0, 600) : "";
  };
  let ganador = null;
  let taskId = null;
  let videoUrl = null;
  let creditos = null;
  let ultimoMotivo = "";
  for (const candidato of candidatos) {
    const generacion = await invocarBuzzy(root, "generate_video", {
      model: candidato.id,
      resolution: candidato.resolucion,
      aspect_ratio: candidato.ratio,
      duration: candidato.duracion,
      prompt,
      image_urls: imageUrls,
      ...(videoUrls.length ? { video_urls: videoUrls } : {}),
    });
    const tid = buscarClave(generacion, /task_?id/i, (v) => typeof v === "string" && v.length > 3) || buscarClave(generacion, /^id$/i, (v) => typeof v === "string" && v.length > 3);
    if (!tid) {
      return { ok: false, error: "Buzzy acepto la generacion pero no devolvio task_id: no hay tarea que seguir y NO se reintenta (reintentar cobraria dos veces).", respuestaGeneracion: generacion };
    }
    taskId = tid;
    paso("generate_video", { taskId, modelo: candidato.id });
    const inicio = Date.now();
    let estadoFinal = "";
    let motivo = "";
    let cerro = false;
    while (Date.now() - inicio < maxEspera) {
      const tarea = await invocarBuzzy(root, "get_task", { task_id: taskId });
      const estadoRemoto = buscarClave(tarea, /state|status/i, (v) => typeof v === "string" && /TASK_STATE|SUCCEEDED|FAILED|PENDING|RUNNING/i.test(v))
        || buscarClave(tarea, /./, (v) => typeof v === "string" && /^TASK_STATE_\w+$/.test(v)) || "";
      estadoFinal = String(estadoRemoto || estadoFinal);
      if (/SUCCEEDED|SUCCESS|COMPLETED/i.test(estadoFinal)) {
        const urlsTarea = recolectarUrls(tarea);
        const hallada = urlsTarea.find((u) => /\.mp4(\?|$)/i.test(u.url)) || urlsTarea.find((u) => /video/i.test(u.clave));
        if (hallada) videoUrl = hallada.url;
        const c = buscarClave(tarea, /credit/i, (v) => Number.isFinite(Number(v)));
        creditos = c === undefined ? null : Number(c);
        paso("get_task", { estado: estadoFinal });
        cerro = true;
        break;
      }
      if (/FAIL|ERROR|CANCEL/i.test(estadoFinal)) {
        motivo = extraerMotivo(tarea);
        paso("get_task", { estado: estadoFinal, ...(motivo ? { motivo } : {}) });
        cerro = true;
        break;
      }
      paso("get_task", { estado: estadoFinal });
      await dormir(intervalo);
    }
    if (videoUrl) { ganador = candidato; break; }
    if (!cerro) {
      return { ok: false, error: `La tarea ${taskId} sigue en curso en Buzzy (ultimo estado: ${estadoFinal || "sin estado"}): NO vuelvas a llamar esta herramienta para el mismo clip sin comprobar antes en Buzzy si la tarea termino, porque una llamada nueva crea otra tarea y cobra dos veces. El video, cuando este, vive en el panel de Buzzy con ese task_id.`, taskId };
    }
    ultimoMotivo = motivo;
    const rechazoSinCosto = /rejected before submission|not available on the user's current plan|no credits were used/i.test(motivo);
    if (!rechazoSinCosto) {
      return { ok: false, error: `Buzzy marco la tarea ${taskId} como ${estadoFinal}${motivo ? `: ${motivo}` : ": el video no se genero."}`, taskId, modelo: candidato.id };
    }
    paso("reintento", { modeloRechazado: candidato.id, motivo });
  }
  if (!videoUrl) {
    return { ok: false, error: `Ningun modelo candidato pudo generar el video.${ultimoMotivo ? ` Ultimo motivo de Buzzy: ${ultimoMotivo}` : ""}`, taskId };
  }

  // 5) Descarga al proyecto y anotacion en el storyboard.
  const m = /T(\d+)-C(\d+)/i.exec(String(clip.id || ""));
  const toma = m ? m[1] : "1";
  const num = m ? m[2] : String(indice + 1);
  const nombreVideo = `video-clip-t${toma}-${num}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.mp4`;
  const carpetaAssets = path.join(root, "public", "assets");
  fs.mkdirSync(carpetaAssets, { recursive: true });
  const absVideo = path.join(carpetaAssets, nombreVideo);
  await descargarArchivo(videoUrl, absVideo);
  const relVideo = `public/assets/${nombreVideo}`;
  paso("descarga", { video: relVideo, bytes: fs.statSync(absVideo).size, urlDescarga: videoUrl });
  estudio.guardarVideoClip(root, indice, relVideo);
  paso("anotado", { video: relVideo });
  return {
    ok: true,
    video: relVideo,
    taskId,
    modelo: ganador.id,
    resolucion: ganador.resolucion,
    formato: ganador.ratio,
    duracion: ganador.duracion,
    creditosConsumidos: creditos,
    ...(creditos == null ? { notaCreditos: "Buzzy no reporto los creditos en get_task: el consumo se ve en el panel de Buzzy." } : {}),
    ...resumenCorto(root),
  };
}

// [BITACORA DE LA GENERACION, 2026-12-03] Cada corrida de la
// herramienta deja su registro paso a paso en
// .editcore/buzzy-ultimo.json del proyecto, con el error
// verbatim si lo hubo. Nacio de un juicio en vivo: la
// herramienta fallo dos veces y el mensaje del error no
// quedo en NINGUN historial (el chat solo guarda el nombre
// de la herramienta que fallo) — diagnosticar dependia de
// cazar un aviso emergente. Con la bitacora, el fallo se lee
// del disco, siempre.
function guardarBitacora(root, bitacora) {
  try {
    const carpeta = path.join(root, ".editcore");
    fs.mkdirSync(carpeta, { recursive: true });
    fs.writeFileSync(path.join(carpeta, "buzzy-ultimo.json"), JSON.stringify(bitacora, null, 2), "utf8");
  } catch { /* la bitacora nunca tumba la generacion */ }
}

async function ejecutarVideoBuzzy(root, args = {}, opciones = {}) {
  const bitacora = { inicio: new Date().toISOString(), clip: Number(args.indice), pasos: [] };
  try {
    const r = await ejecutarVideoBuzzyInterno(root, args, { ...opciones, _bitacora: bitacora });
    if (r && r.ok === false && r.error && !bitacora.error) bitacora.error = r.error;
    bitacora.fin = new Date().toISOString();
    guardarBitacora(root, bitacora);
    return r && typeof r === "object" ? { ...r, bitacora: ".editcore/buzzy-ultimo.json" } : r;
  } catch (err) {
    bitacora.error = String((err && err.message) || err);
    bitacora.fin = new Date().toISOString();
    guardarBitacora(root, bitacora);
    return { ok: false, error: bitacora.error, bitacora: ".editcore/buzzy-ultimo.json" };
  }
}

// [MOTOR LOCAL — ComfyUI en la maquina del usuario, 2026-12-05]
// Orden de Luis: dejar de depender de servicios externos que
// cobran hasta las pruebas. Este motor corre Wan 2.2 5B (GGUF)
// en el ComfyUI local del usuario: $0 por generacion, sin
// creditos. En la GTX 1060 es LENTO (medido en Calili: ~36 min
// por 2 s con FastWan): sirve para probar el mecanismo y para
// clips cortos; la calidad plena (14B / MiniMax-H3 local) se
// activa con la maquina RTX. La bitacora vive en
// .editcore/local-ultimo.json, espejo de la de Buzzy.
// [MOTOR LOCAL REANUDABLE, 2026-12-06] La herramienta ya no
// sostiene una sola llamada durante todo el render: ENCOLA el
// trabajo en ComfyUI, guarda su prompt_id en el clip
// (clip.trabajoLocal) y consulta ESE trabajo en llamadas
// cortas. Si una llamada muere (la capa de pasos del agente
// aborta llamadas largas — probado en vivo: aborto a los
// 2:45), la siguiente llamada reanuda el mismo trabajo; jamas
// se envia una segunda generacion. La autorizacion de la
// compuerta se consume SOLO cuando el servidor ya acepto el
// trabajo: un intento que falla antes de encolar no quema
// nada (la espiral compuerta->cuelgue->reintento que dejo la
// sesion del 2026-12-06 sin clip).
async function ejecutarVideoLocal(root, { indice: indiceCrudo, movimiento, duracionSegundos: duracionCruda, esperaSegundos, fuente: fuenteCruda } = {}) {
  const bitacora = { inicio: new Date().toISOString(), clip: Number(indiceCrudo), motor: "local-comfyui", pasos: [] };
  const paso = (nombre, detalle = {}) => bitacora.pasos.push({ paso: nombre, en: new Date().toISOString(), ...detalle });
  const cerrar = (r) => {
    if (r && r.ok === false && r.error && !r.enCurso) bitacora.error = r.error;
    if (r && r.enCurso) bitacora.enCurso = true;
    bitacora.fin = new Date().toISOString();
    try {
      const carpeta = path.join(root, ".editcore");
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(path.join(carpeta, "local-ultimo.json"), JSON.stringify(bitacora, null, 2), "utf8");
    } catch {}
    return r && typeof r === "object" ? { ...r, bitacora: ".editcore/local-ultimo.json" } : r;
  };
  const fijarTrabajo = (indice, datos) => {
    const e = estudio.leerEstado(root);
    const c = (e.storyboard?.clips || [])[indice];
    if (!c) return;
    if (datos) c.trabajoLocal = datos; else delete c.trabajoLocal;
    estudio.guardarEstado(root, e);
  };
  try {
    const indice = Number(indiceCrudo);
    const estado = estudio.leerEstado(root);
    const clips = estado.storyboard?.clips || [];
    const clip = clips[indice];
    if (!clip) return cerrar({ ok: false, error: `No existe el clip ${indiceCrudo} (hay ${clips.length}).` });
    // [FUENTE DEL VIDEO, 2026-12-07] «fotograma» (default):
    // el motor anima el fotograma anotado del clip (Wan).
    // «referencias»: las fotos del plan (retratos de los
    // presentes + placa de locacion) van como referencias al
    // modelo que las consume directo (MiniMax H3 ref2va, con
    // audio nativo) y NO se necesita fotograma compuesto.
    const fuente = String(fuenteCruda || "").toLowerCase() === "referencias" ? "referencias" : "fotograma";
    let absFoto = "";
    if (fuente === "fotograma") {
      if (!String(clip.fotograma || "").trim()) return cerrar({ ok: false, error: `El clip ${indice + 1} aun no tiene fotograma: el motor local anima el fotograma anotado. No se gasto nada.` });
      absFoto = path.isAbsolute(clip.fotograma) ? clip.fotograma : path.join(root, clip.fotograma);
      if (!fs.existsSync(absFoto)) return cerrar({ ok: false, error: `El fotograma del clip ${indice + 1} («${clip.fotograma}») no esta en el disco. No se gasto nada.` });
      paso("fotograma", { ruta: clip.fotograma, bytes: fs.statSync(absFoto).size });
    }
    const { encolarVideoLocal, consultarVideoLocal, leerConfigLocal, cargarPlantilla } = require("./comfyui-local");
    const esperaMs = Math.max(5, Math.min(150, Number(esperaSegundos) || 90)) * 1000;
    const anotar = (bytes, trabajo) => {
      const carpetaAssets = path.join(root, "public", "assets");
      fs.mkdirSync(carpetaAssets, { recursive: true });
      const nombre = `video-local-clip-t${String((clip.toma ?? Math.floor(indice / 10)) + 1).padStart(2, "0")}-${String(indice + 1).padStart(2, "0")}-${Date.now()}-${Math.floor(Math.random() * 10000)}.mp4`;
      fs.writeFileSync(path.join(carpetaAssets, nombre), bytes);
      const rel = `public/assets/${nombre}`;
      const estado2 = estudio.leerEstado(root);
      const clip2 = (estado2.storyboard?.clips || [])[indice];
      if (clip2) { clip2.video = rel; delete clip2.trabajoLocal; estudio.guardarEstado(root, estado2); }
      marcarEjecucion(root, indice, null);
      paso("anotado", { ruta: rel, bytes: bytes.length });
      return cerrar({ ok: true, clip: indice + 1, video: rel, bytes: bytes.length, motor: "local ComfyUI", modelo: trabajo?.modelos?.difusion || "", workflow: trabajo?.workflow || "", promptId: trabajo?.promptId || "", costo: "$0" });
    };
    const esperarTrabajo = async (trabajo) => {
      const fin = Date.now() + esperaMs;
      for (;;) {
        const c = await consultarVideoLocal(root, trabajo.promptId, { bitacora: paso });
        if (c.estado === "listo") return anotar(c.bytes, trabajo);
        if (c.estado === "error") {
          fijarTrabajo(indice, null);
          marcarEjecucion(root, indice, null);
          return cerrar({ ok: false, error: c.error });
        }
        if (c.estado === "perdido") {
          fijarTrabajo(indice, null);
          marcarEjecucion(root, indice, null);
          return cerrar({ ok: false, error: `El trabajo ${trabajo.promptId} ya no esta en este ComfyUI (ni en su cola ni en su historial): el servidor se reinicio despues de encolarlo. Nada se reenvio; vuelve a llamar la herramienta para encolar uno nuevo.` });
        }
        if (Date.now() >= fin) {
          paso("en-curso", { promptId: trabajo.promptId, desde: trabajo.desde });
          return cerrar({ ok: false, enCurso: true, promptId: trabajo.promptId, error: `El video del clip ${indice + 1} SIGUE RENDERIZANDO en ComfyUI (trabajo ${trabajo.promptId}, encolado ${trabajo.desde}). No es un fallo y no se reenvio nada: vuelve a llamar estudio_generar_video_local con el mismo indice para consultar el MISMO trabajo hasta que termine.` });
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
    };
    // Reanudar manda: si el clip ya tiene un trabajo en el
    // servidor, esta llamada SOLO lo consulta.
    const previo = clip.trabajoLocal && clip.trabajoLocal.promptId ? clip.trabajoLocal : null;
    if (previo) {
      paso("reanudado", { promptId: previo.promptId, desde: previo.desde });
      marcarEjecucion(root, indice, "video", "renderizando");
      return await esperarTrabajo(previo);
    }
    const cfgLocal = leerConfigLocal(root);
    let plantillaLocal = null;
    try { plantillaLocal = cargarPlantilla(root, cfgLocal.workflow); } catch {}
    // [REFERENCIAS, 2026-12-07] Las fotos salen del PLAN del
    // clip (la misma fuente y la misma forma — «referencia» —
    // que el modo referencias de Buzzy): retratos de los
    // presentes verificados en disco y la placa al final. La
    // plantilla trae 4 huecos (3 retratos + placa); si el plan
    // trae mas personajes, van los primeros 3 y el recorte
    // queda declarado en la bitacora, nunca en silencio.
    let rutasReferenciasAbs = null;
    let planReferencias = null;
    let duracionReferencias = null;
    if (fuente === "referencias") {
      const conHuecos = plantillaLocal && Object.values(plantillaLocal.grafo || {}).some((n) => n && n.inputs && Object.keys(n.inputs).some((k) => /^ref_images\.ref_image_\d+$/.test(k)));
      if (!conHuecos) return cerrar({ ok: false, error: `La fuente «referencias» necesita una plantilla con huecos de referencia (la de MiniMax H3: workflow "minimax-h3-ref2va" en .editcore/video-local.json); la config actual usa "${cfgLocal.workflow}", que anima un fotograma. No se gasto nada.` });
      // El plan aporta el dialogo DEL CLIP y el sonido; un
      // plan viejo (sin dialogoClip) se RECONSTRUYE con la
      // funcion real: jamas se consume un plan sin el campo.
      planReferencias = (clip.plan && Array.isArray(clip.plan.dialogoClip)) ? clip.plan : estudio.construirPlanClip(root, estado, indice);
      // [DISCIPLINA DE ENTRADAS, 2026-12-07] Las referencias
      // NO salen de plan.referencias: la Fase 2 empareja por
      // subcadena («Javier» caso dentro de «Javier niño» y
      // viajaron las dos versiones, el adulto de
      // protagonista). Salen de ESTE clip resuelto contra la
      // biblia por nombre exacto (resolverReferenciasClip);
      // la ambiguedad se niega aqui, ANTES de la compuerta.
      const resueltas = resolverReferenciasClip(estado, clip);
      if (resueltas.error) return cerrar({ ok: false, error: resueltas.error });
      const personajesClip = resueltas.personajes || [];
      const elegidas = [];
      const viajeros = [];
      for (const p of personajesClip.slice(0, 3)) {
        if (!p.referencia) {
          return cerrar({ ok: false, error: `El personaje «${p.nombre}» no tiene retrato registrado en la biblia: sin su foto no hay identidad que referenciar. No se gasto nada.` });
        }
        if (estudio.estadoEnDisco(root, p.referencia) !== "ok") {
          return cerrar({ ok: false, error: `El retrato de «${p.nombre}» no esta en el disco: sin el no hay identidad que referenciar. No se gasto nada.` });
        }
        elegidas.push(p.referencia);
        viajeros.push(p);
      }
      if (resueltas.locacion && resueltas.locacion.referencia) {
        if (estudio.estadoEnDisco(root, resueltas.locacion.referencia) !== "ok") {
          return cerrar({ ok: false, error: `La placa de la locacion «${resueltas.locacion.nombre}» no esta en el disco. No se gasto nada.` });
        }
        elegidas.push(resueltas.locacion.referencia);
      }
      if (!elegidas.length) {
        return cerrar({ ok: false, error: "El clip no nombra en su texto ningun personaje ni locacion de la biblia: no hay nada que enviar como referencia. No se gasto nada." });
      }
      paso("referencias", { usadas: elegidas, personajesEnClip: personajesClip.length, recortadas: Math.max(0, personajesClip.length - 3) });
      rutasReferenciasAbs = elegidas.map((r) => (path.isAbsolute(r) ? r : path.join(root, r)));
      // El prompt nombra SOLO a los personajes cuyas fotos
      // viajan, para que cada <Picture N> case con la
      // referencia conectada en su mismo orden.
      planReferencias = { ...planReferencias, referencias: { personajes: viajeros, locacion: resueltas.locacion || null } };
      // [TIEMPOS, 2026-12-07] Si el clip SI tiene dialogo
      // asignado, la duracion debe dejarlo decirse a
      // velocidad natural (~2.4 palabras/s): se extiende
      // hasta el maximo del modelo (15 s) y si ni asi cabe
      // se niega declarandolo — apretar las lineas en la
      // duracion del storyboard fue la causa de las voces
      // rapidas del primer clip en vivo.
      const lineasClip = (Array.isArray(planReferencias.dialogoClip) ? planReferencias.dialogoClip : []).filter((l) => l && String(l.linea || "").trim());
      // [PALABRAS HABLADAS, 2026-12-07] El conteo retira los
      // segmentos entre parentesis de la linea: son
      // acotaciones (accion), no voz — el mismo criterio
      // del plan (construirPlanClip). La linea viaja
      // verbatim completa al prompt; solo el conteo cambia.
      const palabrasClip = lineasClip.reduce((n, l) => n + String(l.linea || "").replace(/\([^)]*\)/g, " ").split(/\s+/).filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length, 0);
      const segundosDialogo = palabrasClip ? Math.ceil(palabrasClip / 2.4) : 0;
      duracionReferencias = Number(duracionCruda) || Number(clip.duracion) || 5;
      if (segundosDialogo > duracionReferencias) {
        if (segundosDialogo > 15) {
          return cerrar({ ok: false, error: `El dialogo asignado a este clip (${palabrasClip} palabras en ${lineasClip.length} lineas) necesita ~${segundosDialogo} s para decirse a velocidad natural (~2.4 palabras/s) y el maximo del modelo es 15 s: no cabe sin apretar las voces. Reparte las lineas entre mas clips del storyboard. No se gasto nada.` });
        }
        paso("tiempos", { palabras: palabrasClip, segundosDialogo, duracionPedida: duracionReferencias, duracionExtendida: segundosDialogo });
        duracionReferencias = segundosDialogo;
      } else if (palabrasClip) {
        paso("tiempos", { palabras: palabrasClip, segundosDialogo, duracionPedida: duracionReferencias });
      }
    }
    // La compuerta de la Fase 3 tambien cubre el motor local:
    // su costo declarado es $0 (sin creditos, sin nube). Se
    // verifica SIN consumir; el consumo ocurre al encolar.
    const compuerta = estudio.verificarCompuerta(root, { indice, paso: "video", consumir: false });
    if (!compuerta.permitido) {
      return cerrar({ ok: false, error: `COMPUERTA: el motor local no gasta creditos ($0), pero el proyecto esta en modo Ask y el paso video de este clip no tiene autorizacion vigente. Autoriza con estudio_autorizar (costo declarado: $0, motor local) o cambia el modo a Auto.`, cotizacion: { motor: "local ComfyUI", costo: "$0 — sin creditos ni servicios externos" } });
    }
    paso("compuerta", { modo: compuerta.modo, costo: "$0", consumo: "al-encolar" });
    const ajustes = estado.ajustes || {};
    const formato = ["16:9", "9:16", "1:1"].includes(ajustes.formato) ? ajustes.formato : "9:16";
    // Resolucion y fps salen de los DATOS, no de supuestos: la
    // plantilla declara sus fps (el 14B trabaja a 16, el 5B y
    // el H3 a 24) y la config del proyecto
    // (.editcore/video-local.json) puede pedir el peldano de
    // resolucion "720p" (default "480p").
    let fpsPlantilla = 24;
    if (plantillaLocal && Number(plantillaLocal.fps)) fpsPlantilla = Number(plantillaLocal.fps);
    const dimsPorRes = {
      "480p": { "9:16": [480, 832], "16:9": [832, 480], "1:1": [640, 640] },
      "720p": { "9:16": [720, 1280], "16:9": [1280, 720], "1:1": [960, 960] }
    };
    let dims, frames, promptFinal;
    if (fuente === "referencias") {
      // El lienzo del H3 lo declara su plantilla (borde corto
      // 768, tope de pixeles del modelo) y la duracion va en
      // su rejilla de cuadros entrenada (124-362 a 24 fps).
      dims = (plantillaLocal.lienzo && plantillaLocal.lienzo[formato]) || [768, 1344];
      frames = framesH3(duracionReferencias || Number(duracionCruda) || Number(clip.duracion) || 5);
      promptFinal = construirPromptVideoH3({ clip, plan: planReferencias, movimiento });
    } else {
      dims = (dimsPorRes[cfgLocal.resolucion] || dimsPorRes["480p"])[formato];
      const duracion = Math.max(2, Math.min(6, Number(duracionCruda) || Number(clip.duracion) || 4));
      frames = Math.floor((duracion * fpsPlantilla) / 4) * 4 + 1;
      promptFinal = String(movimiento || "").trim() || String((clip.plan && clip.plan.promptFotograma) || clip.prompt || clip.descripcion || "cinematic realistic motion, the subject moves naturally");
    }
    marcarEjecucion(root, indice, "video", fuente === "referencias" ? "subiendo referencias" : "subiendo fotograma");
    let enc;
    try {
      enc = await encolarVideoLocal(root, {
        ...(fuente === "referencias" ? { imagenesAbsolutas: rutasReferenciasAbs } : { imagenAbsoluta: absFoto }),
        prompt: promptFinal,
        negativo: "low quality, blurry, distorted, static, watermark, text",
        ancho: dims[0], alto: dims[1], frames, fps: fpsPlantilla,
        semilla: Math.floor(Math.random() * 2 ** 31),
        bitacora: paso,
      });
    } catch (err) {
      // Sin trabajo encolado no hay consumo: la autorizacion
      // sigue vigente para el siguiente intento.
      marcarEjecucion(root, indice, null);
      throw err;
    }
    estudio.consumirAutorizacion(root, { indice, paso: "video" });
    const trabajo = { promptId: enc.promptId, desde: new Date().toISOString(), modelos: enc.modelos, workflow: enc.workflow };
    fijarTrabajo(indice, trabajo);
    marcarEjecucion(root, indice, "video", "renderizando");
    return await esperarTrabajo(trabajo);
  } catch (err) {
    return cerrar({ ok: false, error: String((err && err.message) || err) });
  }
}

module.exports = { registerEstudioTools, resumenCorto, ejecutarPaseIdentidad, ejecutarVideoBuzzy, ejecutarComponerFotograma, ejecutarEscena, candidatosModelosBuzzy, ejecutarVideoLocal, construirPromptVideoH3, intencionDelMomento, framesH3, resolverReferenciasClip };
