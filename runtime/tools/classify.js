"use strict";

/** Portero: una sola decisión por mensaje. Acceso completo aware. */

const STOP_RE = /^\s*(?:alto|detente|cancela|cancelar|stop|para|basta|deten(?:te)?)\s*[.!?]?\s*$/i;
const APPROVAL_RE = /^\s*(?:procede|continua|continúa|hazlo|autorizado|adelante|ejecuta|si|sí|confirmado|procedo|hazlo\s+ya|dale|va|ok|avanza|sigue|de\s+acuerdo|perfecto)\s*[.!?]?\s*$/i;

// Reconocimiento inmediato de opciones de usuario: "OPCION 1", "opción 2", "1", "2.", "elijo 1", "opcion uno"
const OPTION_CHOICE_RE = /^\s*(?:(?:opci[oó]n|alternativa|paso|item|número|numero|nro|num)?\s*([1-9]\d*|uno|dos|tres|cuatro|cinco)\b|[1-9]\d*(?:\s*[.)\-]?\s*$)|(?:elegir|elijo|escojo|ejecuta(?:r)?|aplica(?:r)?|selecciona(?:r)?|tomar)\s+(?:la\s+)?opci[oó]n\s+[1-9]\d*)/i;

// Frases cortas que solo dicen "seguí" ("si avanza", "ok continua por favor", "termínalo").
const CONTINUE_WORDS = new Set([
  "procede", "procedo", "continua", "continúa", "continuar", "continue",
  "sigue", "siguele", "síguele", "avanza", "avanzale", "avánzale", "adelante",
  "hazlo", "dale", "ejecuta", "ejecutalo", "ejecútalo", "autorizado",
  "confirmado", "confirmo", "si", "sí", "ok", "okay", "va", "ya", "termina",
  "terminalo", "termínalo", "acaba", "acabalo", "acábalo", "por", "favor",
  "porfa", "porfavor", "y", "pues", "bueno", "ahora", "todo",
  "1", "2", "3", "4", "5", "6", "7", "8", "9",
  "opcion", "opción", "uno", "dos", "tres", "cuatro", "cinco",
]);
function isContinuePhrase(text = "") {
  const words = String(text || "").toLowerCase().replace(/[.,;:!?¡¿]+/g, " ").trim().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 6 && words.every((w) => CONTINUE_WORDS.has(w));
}
const CONTINUE_TASK_RE = /^\s*(?:contin[uú]a|sigue|avanza|prosigue|adelante)\b.*(?:tarea|ejecut|paso|evidencia|donde\s+qued|activo|activa|trabajo|arregl|correg)/i;
const CHAT_INFO_RE = /\b(?:para\s+qu[eé]\s+(?:sirve|funciona|es)|qu[eé]\s+(?:hace|es)|qui[eé]n\s+eres|c[oó]mo\s+te\s+llamas|ayuda|hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches)\b/i;
// Saludo puro (el mensaje ENTERO es el saludo): es CHAT sin herramientas en
// cualquier modo de permisos. Sin esto, el atajo de Acceso completo convertía
// un "hola" en ASK con allowWrite=true (chat ciego al revés: agente armado
// para saludar).
const PURE_GREETING_RE = /^\s*(?:hola|hi|hello|hey|buenas|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|qu[eé]\s+tal)(?:\s*[,!]?\s*(?:c[oó]mo\s+est[aá]s|todo\s+bien))?\s*[.!?¡¿]*\s*$/i;

// Verbos de cambio/escritura y quejas de error. Ganan sobre TASK_VERIFY_RE si el mensaje pide modificar o reporta fallo.
const TASK_FIX_RE = /\b(?:corr[eií][gj](?:e|ir|alo|alos|ala|alas|eme|me|as)?(?:me|lo|la|los|las)?|arregl(?:a|á|ar|alo|alos|ala|alas|ame|as)?(?:me|lo|la|los|las)?|repar(?:a|á|ar|alo|alos|ala|alas|ame|as)?(?:me|lo|la|los|las)?|solucion(?:a|á|ar|alo|alos|ala|alas|ame|as)?(?:me|lo|la|los|las)?|resu[eé]lve(?:lo|la|los|las|me)?|resolver(?:lo|la|los|las|me)?|corrige|corrije|corrijelo|corrijelos|corrigelo|corrigelos|corrijelas|corrigelas|arregla|arreglá|arreglalo|arreglalos|arreglala|arreglalas|implementa(?:r|lo|los|la|las)?|aplica|aplicá|aplicalo|aplicalos|aplicala|aplicalas|repara|repará|reparalo|reparalos|soluciona|solucioná|solucionalo|solucionalos|crea(?:r|ción)?|creá|genera(?:r)?|generá|escribe|escrib[ií]|modifica(?:r|lo|los|la|las)?|modificá|modificaciones|modificaci[oó]n|refactoriza(?:r)?|actualiza(?:r|lo|los|la|las)?|actualizá|añade|añadí|agrega(?:r|lo|los|la|las)?|agregá|cambia(?:r|lo|los|la|las)?|cambiá|muev\w*|mov[eé]|copiar?|copiá|haz(?:me|lo|la|los|las)?|hacer|hac[eé](?:me|lo|la)?|cr[eé]a(?:me|lo|la)|gen[eé]ra(?:me|lo|la)|arr[eé]gla(?:me|lo|la)|corr[ií][gj]e(?:me|lo|la)|agr[eé]ga(?:me|lo|la)|arma|armá|scaffold|nuevo\s+proyecto|ejecuta(?:r|lo|los|la|las)?|ejecutá|reemplaza(?:r|lo|los|la|las)?|reemplazá|pon[eé]?|setea(?:r)?|borra(?:r)?|elimina(?:r|lo|los|la|las)?|renombra(?:r)?|run_command|run|build|tsc|npx|npm|no\s+(?:abre|entra|carga|funciona|compila|sirve|deja|puedo|muestra|pasa)|sigue\s+(?:sin|roto|fallando|el\s+error|con\s+error|con\s+fallo)|error\s+al\s+(?:abrir|entrar|cargar)|sigue\s+el\s+problema)\b/i;

const TASK_CLONE_RE = /\b(?:clona|clonar|copia\s+esta\s+p[aá]gina|replica(?:r)?\s+(?:esta\s+)?(?:web|p[aá]gina|sitio)|clone_web_page)\b/i;
const HTTP_URL_RE = /https?:\/\/[^\s)>"']+/i;
const TASK_ANALYZE_RE = /(?:^|[^\w])(?:analiz[aá]|analizar|audita(?:r)?|diagnostica(?:r)?|revisa(?:r)?\s+errores|hallazgos|reporte\s+completo|plan\s+de\s+acci[oó]n)(?=\s|$|[.!,?¿¡:])/i;
// Pedidos de análisis formulados con sustantivo ("hazme un análisis", "dame un informe").
const ANALYSIS_NOUN_RE = /\b(?:an[aá]lisis|auditor[ií]a|diagn[oó]stico|forense|informe|reporte|revisi[oó]n\s+(?:del?|de\s+la|completa|general)|evaluaci[oó]n\s+(?:del?|de\s+la))\b/i;
// Verbos genéricos que acompañan al sustantivo sin pedir escritura.
const GENERIC_REQUEST_VERB_RE = /\b(?:haz(?:me)?|hacer|hac[eé](?:me)?|dame|d[eé]me|quiero|necesito|prepara(?:me)?|genera(?:me)?|gen[eé]rame)\b/gi;
const DOCUMENT_OUTPUT_RE = /\b(?:pdf|word|docx|excel|xlsx|csv|archivo|documento)\b/i;

// ============================================================
// NUEVO: LIST-ONLY agresivo — GANA sobre ANALYZE cuando es un pedido puro de listado.
// Captura: "lista X", "listar X", "enumera X", "muéstrame X", "muéstrame los archivos",
// "qué hay en X", "dame los archivos de X", "contenido de X", "explora X",
// "dime qué hay en X", "cuántos archivos", "los archivos de X".
// ============================================================
const TASK_LIST_ONLY_RE = /(?:^|[^\w])(?:list(?:a|ar|ame|ado)?|enumer(?:a|ar|ame)|muestr(?:a|ame|e|ar)|muéstr(?:a|ame|e|ar)|mostr(?:a|ame|ar)|muéstr(?:a|ame)|dame|dime|ense[ñn]ame|decime|ver|qu[eé]\s+hay\s+en|qu[eé]\s+contiene|contenido\s+(?:de|del?)|los\s+archivos\s+(?:de|del?|en)|las\s+carpetas\s+(?:de|del?|en)|cu[aá]ntos?\s+archivos?|cu[aá]ntas?\s+carpetas?|explora(?:r)?|inspecciona(?:r)?\s+(?:solo\s+)?(?:la\s+)?(?:carpeta|directorio)|ls\b|dir\b)(?=\s|$|[.!,?¿¡:])/i;
// Excluir de LIST-ONLY cuando pide explícitamente analizar/diagnosticar.
const LIST_ONLY_EXCLUDE_RE = /\b(?:analiz[aá]|analizar|audita(?:r)?|diagnostica(?:r)?|revisa(?:r)?\s+errores|hallazgos|forense|profund(?:o|a|idad)|completo|completa|reporte|informe|evaluaci[oó]n|busca(?:r)?|buscar|encuentra|localiza|signIn|login|\bauth\b|check_connections|conect(?:a|ar|iones)?|publica(?:r)?|deploy|checklist|supabase|github|vercel|d[oó]nde\s+est[aá]|en\s+qu[eé]\s+archivo)\b/i;

/** Solo LIST-ONLY si hay contexto de carpeta/listado real (evita que "dime" o "muestra" secuestre busquedas). */
const LIST_FOLDER_CONTEXT_RE = /\b(?:carpeta|directorio|folder|archivos?\s+(?:de|del|en)|list(?:a|ar)|\bls\b|\bdir\b|estructura|contenido\s+(?:de|del)|qu[eé]\s+hay\s+en|explor(?:a|ar)|tree)\b/i;

const TASK_LIST_RE = /\b(?:lista|listar|qu[eé]\s+contiene|qu[eé]\s+hay\s+en|contenido\s+de|muestra\s+(?:la\s+)?carpeta|explora|explorar|explorer|directorio|arbol|árbol)\b/i;
const TASK_READ_RE = /\b(?:explica|explicar|lee|leer|describe|describ[eé]|resume|resumir|revisa|revisar|qu[eé]\s+hace|c[oó]mo\s+funciona|para\s+qu[eé]\s+sirve)\b/i;
const PATHISH_RE = /(?:[\\/]|\b[a-z0-9_.-]+\.(?:js|ts|tsx|jsx|mjs|cjs|json|md|css|html|py|rs|go)\b)/i;
const TASK_GIT_RE = /\b(?:commit|push|git\s+status|haz\s+commit)\b/i;
const TASK_DEPLOY_RE = /\b(?:deploy|publica(?:r)?|vercel)\b/i;
const BACKGROUND_RE = /\b(?:segundo\s+plano|en\s+background|background|sin\s+esperar)\b/i;

// Solo matchea si el mensaje EMPIEZA con verbo de verificación.
const TASK_VERIFY_RE = /^\s*(?:verifica(?:r)?|verificá|typecheck|compila(?:r)?|compilá|corre?\s+los?\s+tests?|corre?\s+tsc|pasa?\s+el\s+linter|hac[eé]\s+build|build)\b/i;

function isFullAccess(opts = {}) {
  // Respeta con precisión el escudo de permisos seleccionado por el usuario en la UI
  if (opts.readOnly === true || opts.readonly === true || opts.soloLectura === true) return false;

  const raw = [
    opts.permissionMode, opts.mode, opts.permission, opts.accessMode,
    opts.agentPermission, opts.permissions, opts.perm, opts.level,
  ].filter((v) => v != null && v !== "").map((v) => String(v).toLowerCase().trim());

  const joined = raw.join(" | ");
  // Solo lectura EXPLÍCITA gana sobre cualquier flag de autorización previa:
  // antes, authorizedFromPending/planAuthorizedExecution devolvían true ANTES
  // de llegar al chequeo de solo-lectura del final, y el modo solo-lectura
  // quedaba anulado en silencio (se ofrecían herramientas de escritura).
  if (/(?:solo[\s_-]*lectura|read[\s_-]*only|\breadonly\b|\bchat\b)/i.test(joined)) {
    return false;
  }
  // Si el usuario tiene seleccionado "Preguntar antes de ejecutar" o "Paso a paso", NO es acceso completo
  if (/(?:preguntar|ask|confirm|confirmar|\bstep\b|paso[\s_-]*a[\s_-]*paso)/i.test(joined)) {
    return false;
  }

  // Acceso completo / Modo Agente explícito
  if (
    opts.permissionFull === true
    || opts.fullAccess === true
    || opts.isFullAccess === true
    || opts.accesoCompleto === true
    || opts.isAgent === true
    || opts.agentMode === true
    || opts.planAuthorized === true
    || opts.planAuthorizedExecution === true
    || opts.authorizedFromPending === true
  ) {
    return true;
  }

  // Acceso completo / Agente autónomo (variantes UI EditCore)
  if (/(?:acceso[\s_-]*completo|full[\s_-]*access|\bfull\b|\bagente\b|\bagent\b|aut[oó]nomo)/i.test(joined)) {
    return true;
  }
  if (/(?:solo[\s_-]*lectura|read[\s_-]*only|\breadonly\b|\bchat\b)/i.test(joined)) return false;

  // Nivel numérico o flags anidados
  try {
    if (Number(opts.permissionLevel) >= 2) return true;
    if (opts.permissions && typeof opts.permissions === "object") {
      if (opts.permissions.full === true || opts.permissions.fullAccess === true || opts.permissions.agent === true) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function classify(message, opts = {}) {
  const text = String(message || "").trim();
  const background = BACKGROUND_RE.test(text);
  const full = isFullAccess(opts);

  if (!text) {
    return { kind: "CHAT", label: "Chat vacío", allowTools: false, allowWrite: false, background: false };
  }
  if (STOP_RE.test(text)) {
    return { kind: "STOP", label: "Parada", allowTools: false, allowWrite: false, background: false };
  }
  if (
    APPROVAL_RE.test(text)
    || OPTION_CHOICE_RE.test(text)
    || isContinuePhrase(text)
    || CONTINUE_TASK_RE.test(text)
    || /^INSTRUCCI[OÓ]N AUTORIZADA DEL USUARIO:/i.test(text)
  ) {
    return { kind: "EXECUTE", label: full ? "Ejecución (Acceso completo)" : "Ejecución autorizada", allowTools: true, allowWrite: true, background };
  }
  if (TASK_CLONE_RE.test(text) && HTTP_URL_RE.test(text)) {
    return { kind: "EXECUTE", label: "Clonar web", allowTools: true, allowWrite: true, background };
  }


  // Busqueda en codigo / conexiones: NUNCA LIST si pide modificar/arreglar
  if (/\b(?:busca(?:r)?|buscar|encuentra|localiza|search_files|search_codebase|signIn|d[oó]nde\s+est[aá])\b/i.test(text) && !TASK_FIX_RE.test(text)) {
    return { kind: "ASK", label: "Busqueda en codigo", allowTools: true, allowWrite: false, background };
  }
  if (/\b(?:check_connections|conect(?:a|ar|iones)?|checklist|publica(?:r)?\s+(?:el\s+)?proyecto|qu[eé]\s+falta.*(?:conect|public))\b/i.test(text)
      || (/\b(?:github|vercel|supabase)\b/i.test(text) && /\b(?:conect|public|deploy|checklist|falta)\b/i.test(text))) {
    return { kind: "EXECUTE", label: "Conexiones / publicar", allowTools: true, allowWrite: true, background };
  }

  // ============================================================
  // PRIORIDAD 1: LIST-ONLY explícito (gana sobre ANALYZE)
  // Ej: "lista los archivos de X", "muéstrame la carpeta Y", "qué hay en Z"
  // NO aplica si hay verbo de análisis ("analiza y lista") o sustantivo de análisis ("informe de X").
  // ============================================================
  if (
    TASK_LIST_ONLY_RE.test(text)
    && LIST_FOLDER_CONTEXT_RE.test(text)
    && !LIST_ONLY_EXCLUDE_RE.test(text)
    && !ANALYSIS_NOUN_RE.test(text)
    && !TASK_FIX_RE.test(text.replace(GENERIC_REQUEST_VERB_RE, " "))
    && !TASK_CLONE_RE.test(text)
  ) {
    return { kind: "LIST", label: "Listado", allowTools: true, allowWrite: false, background };
  }

  // PRIORIDAD 2: Análisis con sustantivo ("hazme un análisis", "dame un informe")
  if (
    ANALYSIS_NOUN_RE.test(text)
    && !DOCUMENT_OUTPUT_RE.test(text)
    && !TASK_FIX_RE.test(text.replace(GENERIC_REQUEST_VERB_RE, " "))
  ) {
    return { kind: "ANALYZE", label: "Análisis", allowTools: true, allowWrite: false, background };
  }

  // [EDITCORE-V525-SUBAGENTS] Consultas explícitas ("qué queda por corregir",
  // "no escribas código solo explícame", "explícame el fallo") NO son órdenes de cambio.
  const isExplicitNonMutation = /\b(?:no\s+escribas?\s+c[oó]digo|solo\s+expl[ií]came|s[oó]lo\s+expl[ií]came|solo\s+dime|s[oó]lo\s+dime|sin\s+escribir\s+c[oó]digo|sin\s+tocar\s+c[oó]digo|qu[eé]\s+(?:m[aá]s\s+)?(?:queda|hay|falta|resta)(?:\s+\w+)?\s+por\s+(?:corregir|arreglar|hacer|reparar)|qu[eé]\s+pendientes\s+(?:hay|quedan|tenemos))\b/i.test(text);

  // PRIORIDAD 3: Verbos de cambio (fix gana sobre verify)
  const fixMatch = !isExplicitNonMutation && TASK_FIX_RE.test(text);
  const verifyMatch = TASK_VERIFY_RE.test(text);

  if (fixMatch) {
    const isReadOnly = ["read", "readonly", "solo lectura", "solo-lectura", "chat"].includes(String(opts.permissionMode || "").toLowerCase().trim()) || (opts.allowWrite === false && opts.fullAccess !== true && opts.permissionFull !== true);
    return {
      kind: "EXECUTE",
      label: full ? "Ejecución (Acceso completo)" : "Construcción / Ejecución",
      allowTools: true,
      allowWrite: !isReadOnly,
      background,
    };
  }

  if (verifyMatch) {
    return { kind: "VERIFY", label: "Verificación", allowTools: true, allowWrite: false, background };
  }

  if (TASK_GIT_RE.test(text)) {
    return { kind: "EXECUTE", label: "Git", allowTools: true, allowWrite: true, background };
  }
  if (TASK_DEPLOY_RE.test(text)) {
    return { kind: "EXECUTE", label: "Deploy", allowTools: true, allowWrite: true, background };
  }
  if (TASK_ANALYZE_RE.test(text)) {
    return { kind: "ANALYZE", label: "Análisis", allowTools: true, allowWrite: false, background };
  }
  if (TASK_LIST_RE.test(text)) {
    return { kind: "LIST", label: "Listado", allowTools: true, allowWrite: false, background };
  }
  if (TASK_READ_RE.test(text) || PATHISH_RE.test(text) || isExplicitNonMutation) {
    return { kind: "ASK", label: "Consulta", allowTools: true, allowWrite: false, background };
  }
  // [EDITCORE-V514-P1] La forma interrogativa tolera la puntuación
  // DESPUÉS del signo de cierre: «¿qué queda pendiente?.» — con punto
  // tras el «?» — seguía siendo una pregunta, pero /\?$/ lo rompía y
  // la cadena escapaba de esta detección. Y la vía de prefijos admite
  // el «¿» inicial: anclada a ^, la «¿» la dejaba fuera.
  const isQuestionOrChat = CHAT_INFO_RE.test(text)
    || /\?\s*[.!]*$/.test(text)
    || /^\s*¿?\s*(?:qu[eé]\s+(?:skills|es|hace|son|hay|opinas|diferencia|cambi[oó]|pasa)|cu[aá]l(?:es)?|c[oó]mo|por\s*qu[eé]|qui[eé]n(?:es)?|cu[aá]ndo|hay\b|ya\s+qued[oó]|qued[oó]|ya\s+quedaron|porque\s+se\s+te\s+acaba|es\s+posible)\b/i.test(text);
  // [EDITCORE-V514-P1] FORMA DE ORIENTACIÓN: la lista CERRADA de
  // preguntas de orientación del Mapa (orientation-map.
  // isOrientationQuery). Una pregunta de orientación es información
  // pura TAMBIÉN con acceso completo: no puede caer a EXECUTE por el
  // fallback de la rama full (incidente en vivo de la v5.1.3:
  // «¿qué queda pendiente?.» se ejecutó como tarea y pagó 47.057
  // tokens explorando para responder desde un Mapa que ya traía la
  // respuesta; el carril de orientación de la rama ASK quedó
  // inalcanzable). GUARDA SIMÉTRICA: la vía es SOLO esta lista
  // cerrada, no cualquier interrogante — una orden con «?» retórico
  // o con punto final («¿puedes corregir el error del login?»,
  // «corrige el error del login.») sigue siendo EXECUTE: TASK_FIX_RE
  // ya la devuelve como ejecución en la prioridad 3, antes de esta
  // rama, y la guarda de isPureInfo lo repite abajo. REGLA DE
  // CONVIVENCIA: si en el mismo mensaje conviven una forma de
  // orientación y un verbo de cambio/orden, MANDA LA ORDEN.
  let orientationForm = false;
  try { orientationForm = require("./orientation-map").isOrientationQuery(text) === true; } catch { orientationForm = false; }

  if (PURE_GREETING_RE.test(text)) {
    return { kind: "CHAT", label: "Chat", allowTools: false, allowWrite: false, background: false };
  }

  // En Modo Agente o Acceso Total: NUNCA degradar a CHAT sin herramientas ni pedir cambiar permisos
  if (full) {
    // [EDITCORE-V514-P1] Información pura = forma interrogativa O
    // forma de orientación (lista cerrada), siempre que no conviva
    // un verbo de cambio: si lo hay, manda la orden (EXECUTE).
    const isPureInfo = (isQuestionOrChat || orientationForm) && !TASK_FIX_RE.test(text);
    return {
      kind: isPureInfo ? "ASK" : "EXECUTE",
      label: isPureInfo ? "Consulta en Modo Agente" : "Ejecución (Acceso completo)",
      allowTools: true,
      allowWrite: true,
      background,
    };
  }

  if (isQuestionOrChat) {
    return { kind: "CHAT", label: "Chat", allowTools: false, allowWrite: false, background: false };
  }

  // --- Fix: NO mandar trabajo a CHAT sin tools ---
  // Antes el default era allowTools:false → el modelo decía "no tengo herramientas/permisos"
  // en tareas largas o ambiguas ("termina X", "sigue con Y", "necesito que arregles Z").
  const looksLikeWork = text.length >= 12
    && !/^(hola|hi|hello|hey|gracias|thanks|ok|vale|bien)\b/i.test(text);
  if (looksLikeWork) {
    if (full) {
      return {
        kind: "EXECUTE",
        label: "Ejecución (Acceso completo, default)",
        allowTools: true,
        allowWrite: true,
        background,
      };
    }
    const softFix = /\b(?:necesito|quiero|podr[ií]as?|puedes|ayúdame|ayudame|termina|completa|continua|continúa|sigue|haz|hacer|por\s+favor|error|fallo|roto|no\s+abre|no\s+entra|no\s+funciona|no\s+carga)\b/i.test(text);
    return {
      kind: softFix ? "EXECUTE" : "ASK",
      label: softFix ? "Trabajo (inferido)" : "Consulta con tools",
      allowTools: true,
      allowWrite: softFix,
      background,
    };
  }

  return { kind: "CHAT", label: "Chat", allowTools: false, allowWrite: false, background };
}

function loadProjectMapHelpers() {
  try { return require("../project-map"); }
  catch { try { return require("./project-map"); } catch { return null; } }
}

// Las rutas absolutas pueden tener espacios ("D:\PROGRAMAS IA", "/tmp/CARPETA CON
// ESPACIOS"): se captura el tramo completo (con espacios) y se recorta palabra a
// palabra desde el final hasta dar con la ruta más larga que exista en disco.
// Así el texto que sigue a la ruta ("y dime qué hay.") no se cuela en el destino.
function longestExistingAbsPath(raw) {
  const fs = require("fs");
  const parts = String(raw || "").trim().split(/(\s+)/);
  for (let n = parts.length; n > 0; n -= 1) {
    const candidate = parts.slice(0, n).join("").trim().replace(/[.,;:!?)]+$/, "");
    if (!candidate) continue;
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* sigue */ }
  }
  return "";
}

function longestExistingWindowsPath(text) {
  const m = String(text || "").match(/\b([A-Za-z]:[\\/][^"'`\r\n]*)/);
  if (!m) return "";
  return longestExistingAbsPath(m[1]);
}

function isInsideRoot(root, target) {
  const path = require("path");
  const base = path.resolve(root).toLowerCase();
  const abs = path.resolve(target).toLowerCase();
  return abs === base || abs.startsWith(base + path.sep);
}

function extractListTarget(message, projectRoot = null) {
  const t = String(message || "").trim();
  let candidate = ".";

  // 1) Ruta absoluta Windows (D:\..., C:\...)
  const absWinMatch = t.match(/\b([A-Za-z]:[\\/][^\s"'`]+)/);
  if (absWinMatch) {
    candidate = longestExistingWindowsPath(t) || absWinMatch[1].trim().replace(/[.,;]+$/, "");
    const root = String(projectRoot || "").trim();
    if (!root) return candidate;
    if (!isInsideRoot(root, candidate)) return candidate;
    const mapApi = loadProjectMapHelpers();
    if (mapApi?.resolveExistingTarget) {
      try {
        mapApi.ensureProjectMap?.(root, { maxAgeMs: 5 * 60_000 });
        const resolved = mapApi.resolveExistingTarget(root, candidate);
        return resolved?.target || candidate;
      } catch { return candidate; }
    }
    return candidate;
  }

  // 2) Ruta absoluta Unix (/home/..., /var/...) — también puede llevar espacios.
  const absUnixMatch = t.match(/(?:^|\s)(\/[^\n"'`]+)/);
  if (absUnixMatch && !absUnixMatch[1].startsWith("//")) {
    candidate = longestExistingAbsPath(absUnixMatch[1]) || absUnixMatch[1].trim().replace(/[.,;]+$/, "");
    const root = String(projectRoot || "").trim();
    if (!root) return candidate;
    if (!isInsideRoot(root, candidate)) return candidate;
    const mapApi = loadProjectMapHelpers();
    if (mapApi?.resolveExistingTarget) {
      try {
        mapApi.ensureProjectMap?.(root, { maxAgeMs: 5 * 60_000 });
        const resolved = mapApi.resolveExistingTarget(root, candidate);
        return resolved?.target || candidate;
      } catch { return candidate; }
    }
    return candidate;
  }

  // 3) "de X", "en X", "carpeta X", "directorio X"
  const matchPath = t.match(/(?:directorio|carpeta|folder|en|de|del?)\s+([.\/\\a-zA-Z0-9_\-\s]+?)(?=\s*[.!,?¿¡:]|$)/i);
  if (matchPath) {
    const raw = matchPath[1].trim();
    const stop = new Set(["el", "la", "los", "las", "un", "una", "este", "esta", "mi", "tu", "su", "proyecto"]);
    if (raw && !stop.has(raw.toLowerCase())) {
      candidate = raw;
    }
  } else if (/\b\.\b/.test(t) || t.includes(" .")) {
    candidate = ".";
  }

  const root = String(projectRoot || "").trim();
  if (!root) return candidate || ".";
  const mapApi = loadProjectMapHelpers();
  if (!mapApi?.resolveExistingTarget) return candidate || ".";
  try {
    mapApi.ensureProjectMap?.(root, { maxAgeMs: 5 * 60_000 });
    const resolved = mapApi.resolveExistingTarget(root, candidate);
    return resolved?.target || ".";
  } catch { return candidate || "."; }
}

const MODES = { CHAT: "chat", UNDERSTAND: "understand", DISCOVER: "discover", EXECUTE: "execute" };
const SUB_AGENTS = {
  INTENT: "intent-analyst",
  EXPLORER: "project-explorer",
  IMPLEMENTER: "implementer",
  RESUMER: "task-resumer",
};

const PHASES = {
  CHAT: "understand",
  UNDERSTAND: "understand",
  DISCOVER: "discover",
  EXECUTE: "execute",
};

const READ_ONLY_TOOLS = [
  "list_files", "read_file", "search_files", "project_discovery",
  "codebase_map", "symbol_search", "dependency_search",
  "brain_search", "brain_skill", "brain_tools", "search_brain",
  "list_snapshots", "analyze_circular_dependencies",
  // Nuevas tools de solo lectura
  "web_search", "git_status", "git_log", "git_diff", "list_skills", "read_skill",
  "check_connections", "read_roadmap", "probe_endpoint",
  // [SOCIAL-META FASE 1] social_estado solo LEE el estado de la
  // conexión con Meta guardado en la bóveda (páginas/cuentas, sin
  // tokens): es lectura como check_connections.
  "social_estado",
  // [SOCIAL-FASE 2] tiktok_estado y youtube_estado solo LEEN el
  // estado de su conexión guardado en la bóveda (cuenta/canal, sin
  // tokens): lectura como social_estado.
  "tiktok_estado", "youtube_estado",
  // Herramientas extra del kernel (extra-tools.js): lectura pura, sin guardia
  // de escritura en el despachador. Faltaban aquí y la clasificación derivaba.
  "read_pdf", "docker_ps", "screenshot_page",
  "query_code_graph", "semantic_code_search", "diagnose_code_health",
  // [EDITCORE-DESBLOQUEOS] capture_preview_screenshot es OBSERVACIÓN, como
  // screenshot_page: su único efecto en disco es la carpeta de visión del
  // propio agente (.editcore/vision — contabilidad interna, igual que el
  // expediente, que se escribe en todo turno). Clasificada como escritura,
  // la compuerta única del orquestador la mataba en modo solo lectura y un
  // turno de REVISIÓN VISUAL no podía mirar (P-3 en vivo, dos veces).
  "capture_preview_screenshot",
  // [EDITCORE-INTEGRAL-B4] start_preview es LECTURA por el mismo
  // criterio que la captura: arrancar el preview del PROPIO proyecto no
  // muta ningún archivo del proyecto — lanza un proceso dev/static del
  // IDE y devuelve su URL; su único rastro es el log de runtime del
  // propio IDE (userData), contabilidad interna como .editcore/vision.
  // Clasificarla como escritura impediría justo la conducta del Bloque
  // 4 («verifica en el preview» en un turno de revisión en solo
  // lectura). El proceso que arranca es el dev server del proyecto del
  // usuario, el mismo que el IDE arranca con su botón de preview.
  "start_preview",
  // [EDITCORE-INTEGRAL-B5] delegate_parallel clasificada por fin como
  // LECTURA: sus subagentes son explorer/analyst de solo lectura por
  // construcción (parallel-delegate.js no escribe jamás). Antes NO
  // estaba en ninguna lista: la compuerta no la veía y su permiso
  // dependía de un olvido, no de una decisión — cualquier rol escritor
  // futuro habría entrado sin control. Como lectura, pasa la compuerta
  // también en solo lectura, que es su conducta correcta.
  "delegate_parallel",
  // [ESTUDIO CINEDITCORE — 2026-12-02] Las lecturas del estudio:
  // consultar el estado, el contenido, el guion y la integridad de
  // los activos contra el disco no muta nada.
  "estudio_estado", "estudio_contenido", "estudio_leer_guion", "estudio_verificar_activos", "estudio_cotizar",
  // [MCP EN EL CHAT — 2026-12-03] Listar las herramientas de los
  // servidores MCP configurados es lectura pura.
  "mcp_list_tools",
];
const WRITE_TOOLS = [
  // [EDITCORE-INTEGRAL-B4] rollback_last_change YA estaba en esta lista
  // (era fantasma: clasificada sin definición ni case); ahora la
  // herramienta es real en tools.js y sigue siendo ESCRITURA — restaura
  // el contenido de un archivo — así que pasa por la compuerta única y
  // por la segunda capa de tools.execute como cualquier escritura.
  "write_file", "replace_in_file", "delete_file", "create_project",
  "clone_web_page", "web_scrape", "images_to_code",
  "run_command", "create_pdf", "create_word", "create_excel", "create_csv",
  "inspect_preview", "generate_image", "generate_video", "add_erp_module",
  "deploy_one_click", "publish_project", "fullstack_deploy", "connect_project",
  "audit_env", "supabase_migrate", "scaffold_project",
  "fetch_stock_photo", "run_e2e_pipeline", "rollback_last_change",
  // [FASE2-CONECTAR C-1] graphify_project clasificada por fin como
  // ESCRITURA: su case existía sin clasificación, sin definición y sin
  // guarda — escribía en graphify-out/ fuera de las tres protecciones.
  // [FASE2-BORRAR B-3] Salen dos nombres muertos: capture_preview
  // (deriva sin implementación; la real es capture_preview_screenshot,
  // de SOLO LECTURA) y update_roadmap (sin implementación en ningún
  // sitio del árbol: la clasificación prometía lo que no existe).
  "graphify_project",
  // Nuevas tools de escritura
  "install_skill", "clone_repo", "ingest_to_brain",
  // Del catálogo base del kernel: ejecutan/comprometen el repo y el
  // despachador las protege con allowWrite; no estaban clasificadas.
  "build_project", "git_commit", "git_push",
  // [EDITCORE-INTEGRAL-B5] invoke_subagent clasificada por fin como
  // ESCRITURA: desde el Bloque 1 el rol implementer escribe DE VERDAD
  // vía applyWrite/applyReplace del orquestador, así que una
  // herramienta capaz de mutar sin clasificación era una fuga real —
  // la compuerta única no la veía y pasaba en solo lectura y en step
  // sin autorización. Como escritura, la compuerta la corta con el
  // mismo mensaje diferenciado del contrato (blockedReadOnly en solo
  // lectura; needsAuthorization en step sin autorizar). La segunda capa
  // de tools.execute sigue siendo consciente del rol (explorer es
  // lectura), pero POR LA RUTA DEL KERNEL manda esta clasificación.
  "invoke_subagent",
  // [ESTUDIO CINEDITCORE — 2026-12-02] Las escrituras del estudio:
  // mutan el estado de la produccion (guion, biblia, storyboard,
  // anotaciones, reparacion de referencias y montaje), asi que
  // pasan por la compuerta unica como toda escritura.
  "estudio_cargar_guion", "estudio_guardar_biblia", "estudio_guardar_ajustes",
  "estudio_registrar_foto", "estudio_guardar_storyboard", "estudio_aprobar_storyboard",
  "estudio_anotar", "estudio_montar", "estudio_reparar_referencias", "estudio_componer_fotograma", "estudio_pase_identidad", "estudio_generar_planes", "estudio_desglosar_toma", "estudio_ajustar_clip", "estudio_autorizar", "estudio_ejecutar_escena", "estudio_generar_video_buzzy", "estudio_generar_video_local",
  // [MCP EN EL CHAT — 2026-12-03] Invocar una herramienta MCP puede
  // generar y gastar en el servidor remoto: es escritura.
  "mcp_invoke",
  // [EDITCORE-V513-W3] Herramientas del Mapa de orientación: escribir
  // la MEMORIA del proyecto es escritura (asienta frentes y decisiones
  // con procedencia en el expediente), así que van en WRITE_TOOLS: la
  // compuerta única las corta en solo lectura/paso a paso y el set de
  // preguntas (QUESTION_READ_TOOLS, derivado de READ_ONLY_TOOLS) jamás
  // las ofrece — en un turno de pregunta el agente responde DESDE la
  // memoria sin escribirla; lo que ese turno produzca vía subagentes
  // entra por el destilador (W1), no por estas herramientas.
  "open_map_front", "close_map_front", "note_map_decision",
  // [SOCIAL-META FASE 1] social_conectar completa el OAuth de Meta y
  // GUARDA las credenciales en la bóveda de Conexiones (escritura de
  // estado, aunque sin código solo devuelva la URL de autorización),
  // y social_publicar ESCRIBE en el mundo exterior (un post real en
  // la página o en Instagram): ambas son ESCRITURA y solo entran en
  // turnos ORDEN con escritura autorizada.
  "social_conectar", "social_publicar",
  // [HERRAMIENTA LAST30DAYS — 2026-12-01] investigar_ultimos_30_dias
  // EJECUTA el motor de investigacion (proceso externo con efectos:
  // corre Python y escribe su reporte), igual que run_e2e_pipeline:
  // es ESCRITURA para la compuerta. Sin esta clasificacion el set
  // clasificado (78) no cuadraba con el servido (79).
  "investigar_ultimos_30_dias",
  // [SOCIAL-FASE 2] El mismo criterio para TikTok y YouTube:
  // tiktok_conectar / youtube_conectar completan su OAuth y GUARDAN
  // las credenciales en la bóveda, y tiktok_publicar / youtube_subir
  // ESCRIBEN en el mundo exterior (un video real publicado/subido):
  // las cuatro son ESCRITURA.
  "tiktok_conectar", "tiktok_publicar", "youtube_conectar", "youtube_subir",
  "brain_remember",
];

// Subconjunto curado para MODO CHARLA: lectura ligera, sin análisis pesado.
// Se DERIVA de READ_ONLY_TOOLS (única fuente de clasificación): si un nombre
// saliera de solo-lectura, desaparece de charla solo — jamás puede colarse
// una herramienta de escritura. Antes el orquestador mantenía su copia a mano
// (incluía nombres fantasma sin definición ni despachador: web_scrape,
// list_brain).
const CHAT_READ_TOOLS = new Set([
  "web_search", "list_files", "read_file", "search_files",
  "list_skills", "git_status", "git_log", "git_diff",
  "search_brain", "read_pdf", "screenshot_page", "docker_ps", "check_connections",
].filter((name) => READ_ONLY_TOOLS.includes(name)));
// [EDITCORE-V512-R1] Set de SOLO LECTURA de los TURNOS DE PREGUNTA
// (allowWrite === false fuera de charla: ASK, análisis, solo lectura).
// Es el de charla MÁS capture_preview_screenshot: capturar el preview
// es observación (ya está en READ_ONLY_TOOLS) y el protocolo de
// revisión visual (v4.9.3, INTOCABLE) exige ofrecerla en los turnos
// de revisión para que el modelo pueda mirar antes de juzgar. Se
// deriva de READ_ONLY_TOOLS como el de charla: ninguna herramienta
// de escritura puede colarse.
const QUESTION_READ_TOOLS = new Set([
  ...CHAT_READ_TOOLS,
  "capture_preview_screenshot",
].filter((name) => READ_ONLY_TOOLS.includes(name)));
const ALL_ALLOWED_TOOLS = [...new Set([...READ_ONLY_TOOLS, ...WRITE_TOOLS])];

const TOOL_ALLOWLIST = Object.assign(
  function (modeOrTool) {
    if (TOOL_ALLOWLIST[modeOrTool]) return TOOL_ALLOWLIST[modeOrTool];
    return ALL_ALLOWED_TOOLS.includes(modeOrTool);
  },
  {
    [MODES.CHAT]: [],
    [MODES.UNDERSTAND]: READ_ONLY_TOOLS,
    [MODES.DISCOVER]: READ_ONLY_TOOLS,
    [MODES.EXECUTE]: ALL_ALLOWED_TOOLS,
    includes(toolName) {
      return ALL_ALLOWED_TOOLS.includes(toolName);
    },
    all: ALL_ALLOWED_TOOLS,
  }
);

function resolveExecutionMode(prompt = "", opts = {}) {
  const decision = classify(prompt, opts);
  if (decision.kind === "STOP") return { mode: "STOP", isAgent: false, reason: "stop" };
  if (decision.kind === "CHAT") return { mode: MODES.CHAT, isAgent: false, reason: "chat" };
  if (decision.kind === "ANALYZE" || decision.kind === "LIST" || decision.kind === "ASK") {
    return { mode: MODES.DISCOVER, isAgent: true, reason: "read-only" };
  }
  return { mode: MODES.EXECUTE, isAgent: true, reason: "write" };
}

function isResumeIncompleteAnalysisRequest(prompt = "", options = {}) {
  return /\b(?:contin[uú]a|retoma|reanuda|sigue)\b/i.test(String(prompt || ""))
    && (options.previousIncomplete === true || options.resume === true);
}

function isAnalysisOnlyRequest(prompt = "", allowWrite = false) {
  if (allowWrite === false) return true;
  return /(?:^|[^\w])(?:analiz[aá]|analizar|audita(?:r)?|diagnostica(?:r)?|revisa(?:r)?\s+errores)(?=\s|$|[.!,?¿¡:])/i.test(String(prompt || ""));
}

function analyze(input = {}) {
  const prompt = String(input.prompt || input.message || "").trim();
  return classify(prompt, input);
}

// [EDITCORE-INTEGRAL-B5] Modo efectivo: UNA sola normalización para
// renderer/main/bridge/kernel. Los alias históricos («read», «solo
// lectura», «chat») convergen a "readonly"; cualquier valor inválido
// cae a "step" — el mismo defecto de main (su IPC ya caía a «step»
// ante un valor inválido) y de applyPermissionMode en el renderer.
// Antes convivían tres defectos (renderer nacía «full» con
// allowWrite:false; main nacía «step»; el kernel infería el suyo) y la
// UI podía decir «full» mientras el kernel aplicaba «step».
function normalizePermissionMode(raw) {
  const mode = String(raw || "").toLowerCase().trim();
  if (["readonly", "read", "read-only", "solo lectura", "solo-lectura", "chat"].includes(mode)) return "readonly";
  if (mode === "full") return "full";
  if (mode === "step") return "step";
  return "step";
}

// [EDITCORE-INTEGRAL-B5] Anuncio de modo restrictivo al abrir un chat
// NUEVO: la herencia de modo es por proyecto y persistente; un chat
// nuevo en un proyecto que quedó en solo lectura (o en paso a paso)
// lo ANUNCIA en la primera línea del primer turno, con el modo y cómo
// cambiarlo — antes se heredaba en silencio y el usuario lo descubría
// chocando con la compuerta (así murió la P-3 dos veces). En «full»
// no hay anuncio: nada restrictivo que declarar. Devuelve "" si no
// aplica (chat no nuevo o modo completo).
function buildModeAnnouncement({ permissionMode, isNewChat } = {}) {
  if (isNewChat !== true) return "";
  const mode = normalizePermissionMode(permissionMode);
  if (mode === "readonly") {
    return "ℹ️ **Modo de este chat: Solo lectura** (heredado del proyecto). Puedo leer, buscar y analizar, pero no escribir archivos ni ejecutar comandos. Para cambiarlo, usa el botón de **Permisos** del chat y elige «Pregunta antes» o «Acceso completo».";
  }
  if (mode === "step") {
    return "ℹ️ **Modo de este chat: Pregunta antes (paso a paso)** (heredado del proyecto). Antes de escribir o ejecutar te presentaré el cambio y necesitaré tu «procede». Para cambiarlo, usa el botón de **Permisos** del chat.";
  }
  return "";
}

module.exports = {
  classify,
  analyze,
  resolveExecutionMode,
  isResumeIncompleteAnalysisRequest,
  isAnalysisOnlyRequest,
  isContinuePhrase,
  extractListTarget,
  isFullAccess,
  MODES,
  SUB_AGENTS,
  PHASES,
  READ_ONLY_TOOLS,
  WRITE_TOOLS,
  // [EDITCORE-INTEGRAL-B5] Modo efectivo único + anuncio de chat nuevo.
  normalizePermissionMode,
  buildModeAnnouncement,
  CHAT_READ_TOOLS,
  // [EDITCORE-V512-R1] Set de solo lectura de los turnos de pregunta.
  QUESTION_READ_TOOLS,
  TOOL_ALLOWLIST,
  STOP_RE,
  APPROVAL_RE,
  CHAT_INFO_RE,
  BACKGROUND_RE,
  TASK_FIX_RE,
  TASK_LIST_ONLY_RE,
  TASK_LIST_RE,
};