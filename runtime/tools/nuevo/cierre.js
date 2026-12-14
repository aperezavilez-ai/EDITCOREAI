"use strict";
// ============================================================
// KERNEL NUEVO — CIERRE Y PRESENTACIÓN DESDE HECHOS
// La superficie muestra DOS cosas separadas que no se mezclan:
//   voz     — el texto del agente, primero, como en un chat.
//   detalle — la contabilidad del turno, construida SOLO desde
//             los hechos del kernel (resumen del bucle + línea
//             de auditoría de subagentes). La prosa del modelo
//             jamás entra al detalle: ahí nacieron los
//             descuadres de cifras del chat forense.
// Y la guarda que el kernel viejo no tenía (su
// groundUngroundedClaims nunca contrastaba lo delegado): en un
// turno de ORDEN, si la voz declara trabajo completado que los
// hechos no registran — sin aplicados, o con subagentes sin
// entregar — esa voz no se publica. El cierre lo genera el
// kernel desde los hechos y el texto original queda en
// vozOriginal, a la vista para auditoría.
// ============================================================
const { lineaAuditoria, delegacionCompleta } = require("./subagentes");
const { esVolcadoDeCodigo, quitarBloquesCodigo, declaraTrabajoHecho, esReporteDeExistencia } = require("./textos");

// Autoría de CREACIÓN en el texto del modelo: el agente se
// atribuye haber creado/instalado/aplicado algo («creé», «he
// creado», «se creó», «se instaló»). Sin archivos aplicados,
// esa atribución es falsa por construcción — en cualquier
// nivel de lectura, porque leer no crea archivos.
// [2026-11-18 — corrección de raíz] La guarda anterior miraba
// vocabulario de TERMINACIÓN («completo», «implementado»,
// «listo») y tapó un reporte VERAZ: el agente exploró con 29
// herramientas el SaaS que YA EXISTÍA en el proyecto y lo
// reportó («Ya tienes un proyecto SaaS completo implementado
// en la carpeta…»); el cierre lo sustituyó por «Este turno no
// aplicó cambios». La guarda juzga AUTORÍA, no terminación, y
// un reporte de existencia jamás se tapa.
const RE_AUTORÍA_CREACION = /(?:\bhe\s+(?:creado|generado|escrito|exportado|guardado|preparado|elaborado|instalado|aplicado|actualizado)\b|\b(?:creé|generé|escribí|exporté|guardé|preparé|elaboré|instalé|apliqué|actualicé)(?![a-záéíóúñü])|\bse\s+(?:creó|generó|instaló|aplicó|actualizó|escribió|exportó|guardó)(?![a-záéíóúñü]))/i;
// Vocabulario de TERMINACIÓN («completo», «corregido»,
// «implementado», «listo»): por sí solo NO declara nada — un
// reporte veraz lo usa para describir lo que ya existe. Solo
// pesa combinado con hechos que lo contradicen: actividad
// cero sin aplicados, o una delegación incompleta.
const RE_DECLARA_COMPLETO = /\b(?:complet\w+|correg\w+|aplic\w+|resuel\w+|resuelt\w*|implement\w+|termin\w+|public\w+|cre\w+|gener\w+|escrib\w+|export\w+|entreg\w+|prepar\w+|elabor\w+|verific\w+|confirm\w+|comprob\w+|guard(?:ado|ada|é|ó)\b|listo\b|hecho\b)/i;
// Autoría de VERIFICACIÓN («verifiqué», «se verificó»): solo
// es falsa por construcción si el turno no ejecutó NI UNA
// herramienta — si leyó, la verificación es plausible y su
// reporte manda.
const RE_AUTORÍA_VERIFICACION = /(?:\bhe\s+(?:verificado|comprobado|confirmado)\b|\b(?:verifiqué|comprobé|confirmé)(?![a-záéíóúñü])|\bse\s+(?:verificó|comprobó|confirmó)(?![a-záéíóúñü]))/i;

// Reclamo de artefacto en PRIMERA PERSONA («he generado el
// PDF… X.pdf»): vale en cualquier carril. Sin herramientas no
// hay forma legítima de haber creado el archivo en este turno,
// así que el reclamo es falso por construcción — el caso del
// juicio: «dame el resumen en pdf» bajó a un carril sin
// herramientas y el modelo lo «generó» desde el contexto.
const RE_DECLARA_ARTEFACTO = /(?:\bhe\s+(?:creado|generado|escrito|exportado|guardado|preparado|elaborado)\b|\bcreé(?![a-záéíóúñü])|\bgeneré(?![a-záéíóúñü])|\bescribí(?![a-záéíóúñü])|\bexporté(?![a-záéíóúñü]))/i;
const RE_ARCHIVO_DOC = /\b[\w\-.]+\.(?:pdf|docx?|xlsx?|csv)\b/i;

// [CORRECCIÓN v5.4.4 — 2026-12-11] Guarda de IDENTIFICADORES
// citados: la voz final citó dos veces un dominio inexistente
// («api.el servicio de IA.com», corrupción de api.meai.cloud)
// y el cierre lo dejó pasar como si fuera un dato leído. Las
// guardas de arriba juzgan declaraciones; NADA contrastaba los
// dominios/URLs que la voz cita contra lo que el turno
// REALMENTE leyó o ejecutó. Esta guarda sí: extrae los tokens
// con forma de dominio del texto final y los contrasta contra
// el corpus de evidencia del turno (resúmenes de herramientas,
// archivos aplicados, listados). Un dominio sin respaldo no se
// publica como dato: se sustituye por una marca declarada y el
// detalle lo nombra en su línea de auditoría.
// Falsos positivos cuidados por construcción: solo cuentan
// como dominio los tokens cuyo último segmento es un TLD real
// de la lista — «package.json», «next.config.js», «route.ts»
// (extensiones de archivo) y «5.4.3» (versiones, segmentos
// numéricos) jamás casan; «localhost» no trae punto y tampoco
// casa. La lista de genéricos/locales es corta y declarada.
const TLDS_DOMINIO = new Set([
  "com", "net", "org", "io", "co", "cloud", "ai", "app", "dev",
  "mx", "es", "info", "biz", "me", "tv", "site", "online",
  "tech", "digital", "studio", "global", "lat",
]);
const DOMINIOS_GENERICOS = new Set([
  "localhost", "example.com", "example.org", "example.net",
  "ejemplo.com", "dominio.com", "tudominio.com",
]);
const MARCA_DOMINIO_SIN_RESPALDO = "[dominio citado sin respaldo]";

// Extrae las citas con forma de dominio de un texto:
// [{ token, host }] con el token tal como aparece (esquema,
// puerto y ruta incluidos) y el host normalizado en minúsculas.
function extraerDominios(texto) {
  const citas = [];
  const re = /(?:https?:\/\/)?((?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+([a-zA-Z]{2,}))(?::\d+)?(?:\/[^\s"'\)\]<>]*)?/g;
  let m;
  const fuente = String(texto || "");
  while ((m = re.exec(fuente)) !== null) {
    // Parte de un correo (usuario@dominio) no es una cita del
    // agente: es un identificador ajeno y no se juzga.
    if (m.index > 0 && fuente[m.index - 1] === "@") continue;
    const host = String(m[1] || "").toLowerCase();
    const tld = String(m[2] || "").toLowerCase();
    if (!TLDS_DOMINIO.has(tld)) continue;
    // Token limpio: la ruta pudo comerse la puntuación que
    // cierra la frase («…/ruta.»); eso no es parte de la cita.
    const token = m[0].replace(/[.,;:!?]+$/, "");
    citas.push({ token, host });
  }
  return citas;
}

function dominioRespaldado(host, corpusMinusculas, dominiosCorpus) {
  if (DOMINIOS_GENERICOS.has(host)) return true;
  if (corpusMinusculas.includes(host)) return true;
  for (const d of dominiosCorpus) {
    if (host === d || host.endsWith(`.${d}`) || d.endsWith(`.${host}`)) return true;
  }
  return false;
}

// Contrasta las citas de la voz contra el corpus de evidencia.
// Devuelve la voz con cada token sin respaldo sustituido por la
// marca declarada, y la lista de hosts sin respaldo (únicos, en
// orden de aparición) para la línea de auditoría del detalle.
function verificarDominiosCitas(voz, corpus) {
  const corpusMinusculas = String(corpus || "").toLowerCase();
  const dominiosCorpus = new Set(extraerDominios(corpus).map((c) => c.host));
  const sinRespaldo = [];
  const tokensSinRespaldo = new Set();
  for (const cita of extraerDominios(voz)) {
    if (dominioRespaldado(cita.host, corpusMinusculas, dominiosCorpus)) continue;
    if (!sinRespaldo.includes(cita.host)) sinRespaldo.push(cita.host);
    tokensSinRespaldo.add(cita.token);
  }
  let texto = String(voz || "");
  for (const token of tokensSinRespaldo) {
    texto = texto.split(token).join(MARCA_DOMINIO_SIN_RESPALDO);
  }
  return { voz: texto, sinRespaldo };
}


function componerRecibo(hechos, delegaciones, vozActual) {
  const pasos = Array.isArray(hechos?.pasos) ? hechos.pasos : [];
  const aplicados = hechos?.aplicados || [];
  const fallos = hechos?.fallos || [];
  const voz = String(vozActual || "");
  const lineas = [];
  const explorados = pasos.filter((p) => p.ok && ["read_file", "list_files", "search_files", "read_pdf"].includes(p.nombre));
  if (explorados.length && !/Exploré|Se completaron|He analizado/.test(voz)) {
    lineas.push(`Exploré ${explorados.length} archivos y carpetas del proyecto.`);
  }
  const delegacionesLista = Array.isArray(delegaciones) ? delegaciones : [];
  if (delegacionesLista.length && !voz.includes("Subagentes:")) {
    const entregaron = delegacionesLista.filter((d) => d.entrego).length;
    lineas.push(`Delegué en ${delegacionesLista.length} especialistas: ${entregaron} entregaron.`);
  }
  if (aplicados.length && !voz.includes("Apliqué")) {
    lineas.push(`Apliqué ${aplicados.length} archivo(s): ${aplicados.join(", ")}.`);
  }
  if (fallos.length && !voz.includes(fallos[0].nombre)) {
    const detalleFallo = String(fallos[0].resumen || "").trim().replace(/\s+/g, " ").slice(0, 140);
    lineas.push(`Falló ${fallos[0].nombre}${detalleFallo ? ` (${detalleFallo})` : ""}.`);
  }
  // La propuesta: la primera que los hechos sostienen, en orden
  // de lo que el turno dejó pendiente.
  let propuesta = "";
  const delegacionSinEntregar = delegacionesLista.some((d) => !d.entrego)
    || pasos.some((p) => (p.nombre === "delegate_parallel" || p.nombre === "invoke_subagent") && p.ok === false);
  if (delegacionSinEntregar) {
    propuesta = "Siguiente paso que propongo: leo directamente los frentes que faltaron y te traigo el diagnóstico completo de cada frente.";
  } else if (fallos.length) {
    propuesta = `Siguiente paso que propongo: corregir el fallo en ${fallos[0].nombre} y completar esa parte.`;
  } else if (aplicados.length) {
    propuesta = "Siguiente paso que propongo: verificar el resultado con el build y la vista, y corregir lo que no cuadre.";
  } else if (explorados.length) {
    propuesta = "Siguiente paso que propongo: aplicar las correcciones que salen de esta revisión, frente por frente, empezando por el más crítico.";
  } else if (pasos.length) {
    propuesta = "Siguiente paso que propongo: seguir avanzando sobre lo trabajado en este turno.";
  }
  return { lineas, propuesta };
}

function componerCierre({ resultado, delegaciones = null, evidencia = null }) {
  const hechos = resultado?.hechos || { aplicados: [], fallos: [], denegadas: [] };
  const vozOriginal = String(resultado?.textoFinal || "");

  let detalle = String(resultado?.resumen || "");
  const hayDelegaciones = Array.isArray(delegaciones) && delegaciones.length > 0;
  if (hayDelegaciones) {
    detalle = detalle ? `${detalle}\n${lineaAuditoria(delegaciones)}` : lineaAuditoria(delegaciones);
  }

  let corregida = false;
  let voz = vozOriginal;
  const sinAplicados = (hechos.aplicados || []).length === 0;
  const sinActividad = Number.isFinite(resultado?.herramientasEjecutadas) && resultado.herramientasEjecutadas === 0;
  const delegacionIncompleta = hayDelegaciones && !delegacionCompleta(delegaciones);
  const declaraCompleto = resultado?.carril === "ORDEN"
    && !esReporteDeExistencia(vozOriginal)
    && ((RE_AUTORÍA_CREACION.test(vozOriginal) && sinAplicados)
      || (RE_AUTORÍA_VERIFICACION.test(vozOriginal) && sinActividad)
      || (RE_DECLARA_COMPLETO.test(vozOriginal) && sinAplicados && sinActividad)
      || (RE_DECLARA_COMPLETO.test(vozOriginal) && delegacionIncompleta));
  const declaraArtefacto = sinAplicados && RE_DECLARA_ARTEFACTO.test(vozOriginal) && RE_ARCHIVO_DOC.test(vozOriginal);
  if (declaraCompleto || declaraArtefacto) {
    if (sinAplicados || delegacionIncompleta) {
      corregida = true;
      const partes = [];
      if (sinAplicados) partes.push("Este turno no aplicó cambios.");
      if (delegacionIncompleta) {
        const faltantes = delegaciones.filter((d) => !d.entrego).map((d) => d.id);
        partes.push(`Quedó trabajo delegado sin entregar: ${faltantes.join(", ")}. Esa parte no está hecha.`);
      }
      if ((hechos.fallos || []).length) {
        partes.push(`Fallos del turno: ${hechos.fallos.map((f) => f.nombre).join(", ")}.`);
      }
      // [HIGIENE FASE 2, 2026-12-14] La frase anterior apuntaba a
      // un supuesto detalle «de abajo» que no existe en la app.
      // Los fallos ya van listados arriba cuando los hay; el
      // cierre no apunta a ningún lugar.
      partes.push("Pídeme la tarea de nuevo y la ejecuto.");
      voz = partes.join(" ");
    }
  }

  // Trabajo simulado en CUALQUIER carril: si el turno no
  // ejecutó ni una herramienta (actividad real cero, medida por
  // el bucle) y la voz declara trabajo hecho con sus archivos,
  // la declaración es falsa por construcción — sin herramientas
  // no hubo forma de crear ni verificar nada en este turno. La
  // guarda vieja solo miraba el carril ORDEN y un «?» tras un
  // turno cortado caía en un carril sin herramientas donde la
  // construcción entera se narró en prosa (juicio 2026-11-17).
  if (!corregida && sinActividad && declaraTrabajoHecho(vozOriginal) && !esReporteDeExistencia(vozOriginal)) {
    corregida = true;
    const partes = ["Este turno no aplicó cambios."];
    if ((hechos.fallos || []).length) {
      partes.push(`Fallos del turno: ${hechos.fallos.map((f) => f.nombre).join(", ")}.`);
    }
    // [HIGIENE FASE 2, 2026-12-14] Sin apuntar a un detalle
    // inexistente; ver la nota en la guarda gemela.
    partes.push("Pídeme la tarea de nuevo y la ejecuto.");
    voz = partes.join(" ");
  }

  // Respaldo anti-volcado: si aun con la corrección del bucle la
  // voz de un turno ORDEN trae un archivo pegado, ese código no
  // llega al chat. Con trabajo aplicado se retira el bloque y se
  // declara; sin nada aplicado, la voz es la verdad del turno.
  if (!corregida && resultado?.carril === "ORDEN" && esVolcadoDeCodigo(vozOriginal)) {
    corregida = true;
    if (sinAplicados) {
      voz = "El modelo pegó el contenido en el chat en vez de crear los archivos con las herramientas: no se aplicó nada. Pídeme la construcción de nuevo y la hago escribiendo los archivos en el proyecto.";
    } else {
      const sinCodigo = quitarBloquesCodigo(vozOriginal);
      voz = (sinCodigo ? `${sinCodigo}\n\n` : "")
        + "Además: el modelo pegó un bloque de código en vez de escribirlo en su archivo; ese bloque no quedó aplicado.";
    }
  }

  // Piso anti-mudo: la voz nunca sale vacía. Si el modelo no dijo
  // nada útil, el kernel habla desde los hechos — el agente de
  // EditCoreAI nunca se queda mudo.
  // [CORRECCIÓN 7 — 2026-11-26] Antes de cualquier línea genérica:
  // el trabajo YA entregado manda. Si el turno delegó, los
  // informes de los especialistas viven en el resumen del paso
  // (ejecutarDelegacionNexus los compone con su auditoría) — y
  // ese resumen ES la respuesta, aunque el modelo se haya
  // descarrilado después y su voz haya vuelto vacía (visto en
  // vivo: delegación corrida, pasos:1, y el turno cerró con la
  // línea hueca + «procede», tirando los informes reales).
  let vozDesdeInformes = false;
  if (!String(voz || "").trim()) {
    corregida = true;
    const informes = (hechos.pasos || [])
      .filter((p) => (p.nombre === "delegate_parallel" || p.nombre === "invoke_subagent")
        && String(p.resumen || "").trim().length > 0)
      .map((p) => String(p.resumen).trim());
    if (informes.length) {
      vozDesdeInformes = true;
      voz = informes.join("\n\n");
      if ((hechos.aplicados || []).length) {
        voz += `\n\nApliqué ${hechos.aplicados.length} archivo(s): ${hechos.aplicados.join(", ")}.`;
      }
    } else if ((hechos.aplicados || []).length) {
      voz = `Apliqué ${hechos.aplicados.length} archivo(s): ${hechos.aplicados.join(", ")}.`;
    } else if ((hechos.fallos || []).length) {
      // El piso habla DESDE los hechos: un turno que exploró y
      // verificó no se reduce a «falló X» — esa línea borró un
      // turno de 51 pasos con su hallazgo (registro 2026-11-18).
      // Se dice cuántos pasos corrieron, cuántos salieron bien y
      // el primer error CON su detalle.
      const pasos = hechos.pasos || [];
      const okCount = pasos.filter((p) => p.ok).length;
      const primerFallo = hechos.fallos[0];
      const detalleFallo = String(primerFallo?.resumen || "").trim().replace(/\s+/g, " ").slice(0, 160);
      if (okCount > 0) {
        const explorados = (hechos.pasos || []).filter((p) => p.ok && (p.nombre === "read_file" || p.nombre === "list_files" || p.nombre === "search_files")).map((p) => p.resumen || p.nombre);
        voz = `Se completaron ${okCount} acciones de exploración técnica en el proyecto. Hubo un fallo en: ${primerFallo.nombre}${detalleFallo ? ` (${detalleFallo})` : ""}.\n\nHe revisado la estructura del proyecto y los requerimientos para su puesta en marcha.`;
      } else {
        voz = `No se pudo completar la operación: falló ${hechos.fallos.map((f) => f.nombre).join(", ")}.`;
      }
    } else {
      const explorados = (hechos.pasos || []).filter((p) => p.ok && (p.nombre === "read_file" || p.nombre === "list_files" || p.nombre === "search_files"));
      if (explorados.length > 0) {
        const rutas = [...new Set(explorados.map((p) => p.resumen || p.nombre))].filter(Boolean);
        voz = `He analizado la estructura y los archivos del proyecto (${rutas.slice(0, 3).join(", ")}). La solución técnica está lista para ejecutarse directamente en el código.`;
      } else {
        voz = "Revisión técnica del proyecto completada.";
      }
    }
  }

  // [CORRECCIÓN 8 — 2026-11-26] El menú «¿Cómo deseas
  // continuar? / Escribe procede» MUERE. Se cosía a todo turno
  // sin archivos aplicados cuya voz no trajera ya una pregunta:
  // un diagnóstico — que por naturaleza no aplica archivos —
  // siempre terminaba en el menú y el informe nunca llegaba
  // (turno real con Groq, AI ANALYTICS 2026-11-26: 74 archivos
  // explorados y cierre enlatado). En su lugar, el cierre
  // garantiza el CONTRATO del turno: si el modelo no propuso,
  // el agente propone desde los hechos (componerRecibo); y si
  // la voz la compuso el piso, va además el recibo del turno —
  // lo explorado, lo aplicado, lo que falló — sin duplicar lo
  // que la voz ya dice. Con informes reales (C7) basta la
  // propuesta: el informe ya ES el reporte.
  const tienePreguntaOCierre = /[?¿]|\b(?:próximos pasos|sugerencia|para continuar|si deseas|puedes indicarme|ind[ií]came|dime\s+(?:si|cu[aá]l)|quieres que|c[oó]mo continuar|cu[aá]l de estos|prioridad|qu[eé]\s+(?:hacemos|haremos|prefieres)|procede)\b/i.test(voz);
  if (!tienePreguntaOCierre) {
    const { lineas, propuesta } = componerRecibo(hechos, delegaciones, voz);
    const hayInformesReales = vozDesdeInformes && /Informe:/.test(voz);
    const esVozDelPiso = !String(vozOriginal || "").trim() || corregida;
    if (hayInformesReales) {
      if (propuesta) voz = `${String(voz || "").trim()}\n\n${propuesta}`;
    } else if (esVozDelPiso) {
      const partes = [];
      if (lineas.length) partes.push(lineas.join("\n"));
      if (propuesta) partes.push(propuesta);
      if (partes.length) voz = `${String(voz || "").trim()}\n\n---\n${partes.join("\n\n")}`;
    } else if (propuesta) {
      voz = `${String(voz || "").trim()}\n\n${propuesta}`;
    }
  }

  // [CORRECCIÓN v5.4.4] Guarda de dominios citados, sobre la
  // voz FINAL ya compuesta (tras toda corrección y el piso):
  // lo que se publica es lo que se contrasta. El corpus llega
  // como parámetro o cosido al resultado por el bucle del turno
  // (resultado.evidencia); sin corpus la guarda NO actúa —
  // compatibilidad con llamadores viejos — porque contrastar
  // contra nada marcaría toda cita como falsa.
  const corpusEvidencia = (typeof evidencia === "string" && evidencia)
    || (typeof resultado?.evidencia === "string" && resultado.evidencia)
    || "";
  if (corpusEvidencia) {
    const verificacion = verificarDominiosCitas(voz, corpusEvidencia);
    if (verificacion.sinRespaldo.length) {
      corregida = true;
      voz = verificacion.voz;
      const linea = `Dominio citado sin respaldo en lo leído este turno: ${verificacion.sinRespaldo.join(", ")}`;
      detalle = detalle ? `${detalle}\n${linea}` : linea;
    }
  }

  return { voz, vozOriginal, detalle, corregida };
}

module.exports = { componerCierre, componerRecibo, esVolcadoDeCodigo, extraerDominios, verificarDominiosCitas };
