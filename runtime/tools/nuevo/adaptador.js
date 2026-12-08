"use strict";
// ============================================================
// KERNEL NUEVO — ADAPTADOR A LOS CONTRATOS REALES
// El kernel nuevo no reimplementa proveedor ni herramientas:
// se conecta a lo que ya está probado en vivo —
//   callChat            (../provider.js)
//   tools.execute       (../tools.js)
//   tools.getToolDefinitions
// traduciendo formatos en los dos sentidos:
//  - Las definiciones que viajan al proveedor se filtran por
//    el carril (en CONVERSACION viajan CERO: el mecanismo, no
//    una instrucción).
//  - callChat devuelve toolCalls en forma OpenAI
//    ({function:{name, arguments:JSON}}) y usage normalizado
//    ({input_tokens, output_tokens}); el bucle trabaja con su
//    formato propio ({nombre, args} y uso.total).
//  - La salida lleva la forma que el bridge ya consume
//    (text / steps / kind / usage / mutations / incomplete),
//    más el detalle de hechos y la marca de cierre corregida.
// Las dependencias se inyectan (deps) para poder probar el
// adaptador sin proveedor ni disco; el bridge inyecta las
// reales.
// ============================================================
const path = require("path");
const fs = require("fs");
const { ejecutarTurno } = require("./turno");
const { decidirTurno, contextoDesdeHistorial } = require("./despacho");
const { componerCierre } = require("./cierre");
const { componerPlanTurno } = require("./plan");
const { SISTEMA_NUCLEO, SISTEMA_NEXUS_V4, SISTEMA_NEXUS_V5, SISTEMA_NEXUS_LOCAL, RESPUESTA_ADN_NEXUS_V5, esConsultaDeIdentidad } = require("./textos");
const { parseTextToolCalls, stripTextToolMarkup } = require("../parse-text-tools");
const { VISION_ACK_RULE } = require("../../vision-intake");

// [CORRECCIÓN 1 — RUTEO NEXUS, auditoría 2026-11-24]
// La llave de Groq se resuelve desde la configuración de la PROPIA
// app, en este orden:
//   1. input.groqApiKey — lo que main.js resolvió de la bóveda
//      (secure-config) al abrir el turno.
//   2. helpers.groqApiKey / helpers.resolveGroqApiKey — la misma
//      costura vía helpers del bridge.
//   3. La llave del propio turno, si ya es de Groq (gsk_): es la
//      que la app configuró para este proveedor.
//   4. Un perfil de Groq entre los perfiles que la app pasa
//      (fallbackProfiles / providerProfiles).
//   5. GROQ_API_KEY del entorno del proceso.
//   6. El .env / .env.local de la RAÍZ DE ESTA APP (desarrollo).
// Lo que se elimina: leer el .env de EDITCORE-MODEL — Nexus no
// puede depender del archivo de otro proyecto; si ese archivo no
// está, el ruteo caía al local chico EN SILENCIO (el fallo que
// esta corrección cierra). La fuente queda registrada en la ruta
// del turno para que cualquier degradación sea visible.
function esLlaveGroq(valor) {
  return typeof valor === "string" && valor.trim().startsWith("gsk_");
}

function leerLlaveGroqDeArchivo(rutaArchivo) {
  try {
    if (!fs.existsSync(rutaArchivo)) return "";
    const content = fs.readFileSync(rutaArchivo, "utf8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("GROQ_API_KEY=")) {
        const val = trimmed.split("=", 2)[1]?.trim().replace(/^["']|["']$/g, "");
        if (val && !val.includes("pega_aqui") && val.startsWith("gsk_")) return val;
      }
    }
  } catch { /* ignore */ }
  return "";
}

function resolverLlaveGroq(input = {}) {
  const deInput = typeof input.groqApiKey === "string" ? input.groqApiKey.trim() : "";
  if (esLlaveGroq(deInput)) return { llave: deInput, fuente: "app" };
  const helpers = input.helpers && typeof input.helpers === "object" ? input.helpers : {};
  const deHelpers = typeof helpers.groqApiKey === "string" ? helpers.groqApiKey.trim() : "";
  if (esLlaveGroq(deHelpers)) return { llave: deHelpers, fuente: "app" };
  if (typeof helpers.resolveGroqApiKey === "function") {
    try {
      const resuelta = String(helpers.resolveGroqApiKey() || "").trim();
      if (esLlaveGroq(resuelta)) return { llave: resuelta, fuente: "app" };
    } catch { /* la costura nunca tumba el turno */ }
  }
  const delTurno = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (esLlaveGroq(delTurno)) return { llave: delTurno, fuente: "turno" };
  const perfiles = [
    ...(Array.isArray(input.fallbackProfiles) ? input.fallbackProfiles : []),
    ...(Array.isArray(input.providerProfiles) ? input.providerProfiles : []),
  ];
  for (const p of perfiles) {
    const url = String(p?.apiBaseUrl || p?.baseUrl || "");
    const clave = typeof p?.apiKey === "string" ? p.apiKey.trim() : "";
    if (/api\.groq\.com/i.test(url) && esLlaveGroq(clave)) return { llave: clave, fuente: "perfil" };
  }
  const deEntorno = typeof process.env.GROQ_API_KEY === "string" ? process.env.GROQ_API_KEY.trim() : "";
  if (esLlaveGroq(deEntorno)) return { llave: deEntorno, fuente: "entorno" };
  // La raíz de la app queda a TRES niveles desde runtime/tools/nuevo
  // (nuevo → tools → runtime → raíz). Con dos niveles el lector caía
  // en runtime/.env y la llave de la raíz jamás se encontraba — el
  // defecto que el juicio en vivo del 2026-11-24 dejó al descubierto.
  const deArchivo = leerLlaveGroqDeArchivo(path.join(__dirname, "..", "..", "..", ".env"))
    || leerLlaveGroqDeArchivo(path.join(__dirname, "..", "..", "..", ".env.local"));
  if (deArchivo) return { llave: deArchivo, fuente: "archivo-app" };
  return { llave: "", fuente: null };
}

function totalDeUso(usage) {
  if (!usage || typeof usage !== "object") return 0;
  return Number(
    usage.total
    || usage.total_tokens
    || (Number(usage.input_tokens || usage.prompt_tokens || 0) + Number(usage.output_tokens || usage.completion_tokens || 0)),
  ) || 0;
}

function normalizarToolCalls(toolCalls) {
  return (Array.isArray(toolCalls) ? toolCalls : []).map((tc) => {
    if (tc && typeof tc === "object" && tc.function) {
      let args = {};
      try { args = JSON.parse(tc.function.arguments || "{}"); } catch { args = {}; }
      return { nombre: String(tc.function.name || ""), args: args && typeof args === "object" ? args : {} };
    }
    let args = tc?.args && typeof tc.args === "object" ? tc.args : {};
    if (!Object.keys(args).length && tc?.arguments) {
      // Dialecto suelto { name, arguments }: la cadena se parsea,
      // el objeto se usa tal cual.
      if (typeof tc.arguments === "object") args = tc.arguments;
      else { try { args = JSON.parse(tc.arguments); } catch { args = {}; } }
    }
    return {
      nombre: String(tc?.nombre || tc?.name || ""),
      args: args && typeof args === "object" ? args : {},
    };
  });
}

// Formato del bucle -> mensajes OpenAI (con tool_call_id en
// orden: cada bloque de herramienta consume los ids del bloque
// assistant que lo pidió). Las imágenes del turno (data: o
// http, ya filtradas) viajan como partes image_url del ÚLTIMO
// mensaje de usuario, el formato que el proveedor ya acepta.
function aMensajesProveedor(mensajes, imagenes = []) {
  const salida = [];
  let pendientes = [];
  let contador = 0;
  const lista = mensajes || [];
  let ultimoUsuario = -1;
  lista.forEach((m, i) => { if (m.role === "user") ultimoUsuario = i; });
  for (let idx = 0; idx < lista.length; idx++) {
    const m = lista[idx];
    if (m.role === "assistant" && Array.isArray(m.toolCalls)) {
      const ids = m.toolCalls.map(() => `call_${contador++}`);
      pendientes = ids.slice();
      salida.push({
        role: "assistant",
        content: "",
        tool_calls: m.toolCalls.map((tc, i) => ({
          id: ids[i],
          type: "function",
          function: { name: tc.nombre, arguments: JSON.stringify(tc.args || {}) },
        })),
      });
      continue;
    }
    if (m.role === "tool") {
      salida.push({
        role: "tool",
        tool_call_id: pendientes.shift() || `call_${contador++}`,
        name: m.nombre,
        content: String(m.content || ""),
      });
      continue;
    }
    if (m.role === "user" && idx === ultimoUsuario && imagenes.length) {
      salida.push({
        role: "user",
        content: [
          { type: "text", text: String(m.content || "") },
          ...imagenes.map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      });
      continue;
    }
    salida.push({ role: m.role, content: String(m.content || "") });
  }
  return salida;
}

// [v5.2.7 — tiempos] Tope de SALIDA por carril, en el cable: los
// carriles sin herramientas responden y proponen — no ejecutan — y
// su respuesta útil cabe en estos topes. Sin tope, una pregunta de
// estado hacía recitar al modelo el expediente entero (la tabla
// forense completa) y la generación se comía el turno. ORDEN queda
// sin tope: su presupuesto duro ya vive en el bucle (300k tokens).
// Topes de salida por carril: CONVERSACION es breve por diseño
// (la enfermedad original era recitar expedientes enteros); pero
// PROPUESTA y CONSULTA entregan textos que el usuario lee
// ENTEROS — con 2500, una propuesta MVP se cortaba a mitad de
// frase (finish_reason "length") y el muñón se presentaba como
// respuesta plena. La continuación por corte (turno.js) repara
// el resto de casos.
const TOPE_SALIDA_POR_CARRIL = { CONVERSACION: 1500, PROPUESTA: 8000, CONSULTA: 4000, ORDEN: 0 };

// [v5.2.7 — corrección] Tope de inactividad por intento: si el
// proveedor no entrega ni un byte en 90 s, el intento muere y el
// reintento (avisado) decide. El histórico era 300 s: una espera
// muda de hasta 5 minutos por intento.
const TIMEOUT_INTENTO_MS = 90_000;

// [CORRECCIÓN 4 — DIETA LOCAL, 2026-11-24] Definiciones a dieta
// para el modelo propio: descripción de una frase y esquema sin
// descripciones por propiedad. delegate_parallel e invoke_subagent
// viajan ÍNTEGRAS: su esquema es el contrato de la delegación
// (Corrección 2) y recortarlo rompería la forma de las tareas.
const DEFINICIONES_INTACTAS_LOCAL = new Set(["delegate_parallel", "invoke_subagent"]);
function slimDefinicionesLocal(definiciones) {
  return (definiciones || []).map((d) => {
    const f = d?.function;
    if (!f || DEFINICIONES_INTACTAS_LOCAL.has(f.name)) return d;
    const props = {};
    const src = f.parameters?.properties || {};
    for (const k of Object.keys(src)) props[k] = { type: src[k]?.type || "string" };
    return {
      type: "function",
      function: {
        name: f.name,
        description: String(f.description || "").split(". ")[0].slice(0, 110),
        parameters: { type: "object", properties: props, required: f.parameters?.required || [] },
      },
    };
  });
}
function crearLlamarModelo({ callChat, perfil, definiciones, projectRoot, onTextDelta, maxTokens = 0, onAviso = null, latidoMs = 15000, onRespuestaCruda = null }) {
  const porNombre = new Map();
  for (const d of definiciones || []) {
    const nombre = d?.function?.name;
    if (nombre) porNombre.set(nombre, d);
  }
  // Frontera del prefijo cacheable del turno: el mensaje del
  // usuario que abrió el turno. Todo lo anterior (sistema +
  // historial + ese mensaje) es idéntico entre las llamadas
  // del turno; lo que crece (llamadas y resultados) va detrás.
  // withCacheControl la espera del kernel — sin ella el
  // proveedor marcaba solo system + primer user y el grueso
  // del historial se reenviaba sin caché en cada paso.
  let fronteraCache = -1;
  return async function llamarModelo({ mensajes, herramientas }) {
    const tools = (herramientas || []).map((n) => porNombre.get(n)).filter(Boolean);
    // Streaming en vivo: los deltas de CONTENIDO del proveedor (el
    // razonamiento nunca) se reenvían a la superficie agrupados —
    // cada ~120 ms o al juntar un tramo — para no inundar el IPC.
    // El texto que vale es el de la respuesta completa; los deltas
    // solo pintan el avance (la fase narration_delta del renderer,
    // la misma que pintaba el kernel viejo). Sin callback, el turno
    // corre igual, solo que sin pintado en vivo.
    // [v5.2.7 — corrección] El pintado pasa por un filtro de
    // protocolo: cuando el modelo emite una llamada como TEXTO
    // (p. ej. <|tool_call|>…), el bloque se retiene y se descarta
    // — jamás se pinta. Sin filtro, el marcado crudo se veía en
    // el chat en vivo aunque el texto final ya viniera limpio.
    const APERTURAS_DELTA = [
      { re: /<\|tool_call\|>/, cierre: /<\|tool_call\|>/ },
      { re: /<tool_code>/, cierre: /<\/tool_code>/ },
      { re: /<tool_call>/, cierre: /<\/tool_call>/ },
      { re: /<tool_use>/, cierre: /<\/tool_use>/ },
      { re: /<dots_function_call>/, cierre: /<\/dots_function_call>/ },
      { re: /<function\s*=/, cierre: /<\/function>/ },
      // Dialecto JSON: la apertura es el inicio del objeto y el
      // «cierre» es su llave balanceada (centinela JSON_BALANCE).
      { re: /\{\s*"(?:tool|function)"\s*:/, cierre: "JSON_BALANCE" },
    ];
    let pendienteDelta = "";
    let cierreBloqueDelta = null;
    let temporizadorDelta = null;
    const emitirDelta = (s) => { if (s) { try { onTextDelta(s); } catch { /* pintar nunca tumba el turno */ } } };
    const vaciarDelta = (forzar = false) => {
      if (temporizadorDelta) { clearTimeout(temporizadorDelta); temporizadorDelta = null; }
      if (typeof onTextDelta !== "function") { pendienteDelta = ""; cierreBloqueDelta = null; return; }
      for (;;) {
        if (cierreBloqueDelta) {
          if (cierreBloqueDelta === "JSON_BALANCE") {
            // La apertura ya se consumió con la profundidad en 1:
            // se busca la llave que la balancea, respetando las
            // cadenas. Si aún no llega, se espera más stream.
            let profundidad = 1;
            let enCadena = false;
            let escape = false;
            let finJson = -1;
            for (let j = 0; j < pendienteDelta.length; j++) {
              const ch = pendienteDelta[j];
              if (enCadena) {
                if (escape) escape = false;
                else if (ch === "\\") escape = true;
                else if (ch === '"') enCadena = false;
                continue;
              }
              if (ch === '"') enCadena = true;
              else if (ch === "{") profundidad++;
              else if (ch === "}") {
                profundidad--;
                if (profundidad === 0) { finJson = j; break; }
              }
            }
            if (finJson < 0) {
              if (forzar) { pendienteDelta = ""; cierreBloqueDelta = null; continue; }
              return;
            }
            pendienteDelta = pendienteDelta.slice(finJson + 1);
            cierreBloqueDelta = null;
            continue;
          }
          const fin = pendienteDelta.search(cierreBloqueDelta);
          if (fin < 0) {
            if (forzar) { pendienteDelta = ""; cierreBloqueDelta = null; }
            return;
          }
          const corte = pendienteDelta.slice(fin).match(cierreBloqueDelta)[0].length;
          pendienteDelta = pendienteDelta.slice(fin + corte);
          cierreBloqueDelta = null;
          continue;
        }
        let apertura = null;
        let idxApertura = -1;
        for (const a of APERTURAS_DELTA) {
          const i = pendienteDelta.search(a.re);
          if (i >= 0 && (idxApertura < 0 || i < idxApertura)) { idxApertura = i; apertura = a; }
        }
        if (apertura) {
          emitirDelta(pendienteDelta.slice(0, idxApertura));
          // La apertura se consume ANTES de buscar el cierre: en
          // el formato Gemma apertura y cierre son el MISMO
          // marcador, y sin consumirla el propio abridor se
          // confundía con el cierre y el bloque se pintaba.
          const largoApertura = pendienteDelta.slice(idxApertura).match(apertura.re)[0].length;
          pendienteDelta = pendienteDelta.slice(idxApertura + largoApertura);
          cierreBloqueDelta = apertura.cierre;
          continue;
        }
        // Sin apertura a la vista: se emite todo menos una cola
        // corta (un marcador puede venir partido entre deltas);
        // al forzar, la cola pasa por el limpiador completo.
        if (forzar) {
          emitirDelta(stripTextToolMarkup(pendienteDelta));
          pendienteDelta = "";
        } else if (pendienteDelta.length > 16) {
          emitirDelta(pendienteDelta.slice(0, -16));
          pendienteDelta = pendienteDelta.slice(-16);
        }
        return;
      }
    };
    // UN intento contra el proveedor, con sus tiempos medidos en
    // el cable: cuándo llegó el primer delta de CONTENIDO (el
    // razonamiento no pinta ni cuenta) y cuánto duró. El desglose
    // separa «el modelo tardó en empezar» de «tardó generando».
    let avisoDado = false;
    const intentar = async () => {
      const t0 = Date.now();
      let primerMs = null;
      // Latido de espera: mientras no llega el primer delta de
      // CONTENIDO (el razonamiento no cuenta ni se pinta), el
      // turno dice que sigue en ello cada latidoMs. Un minuto de
      // silencio total ante un «Trabajando…» se siente roto
      // aunque la espera sea del proveedor (juicio en vivo,
      // 2026-11-17). Sin onAviso no hay latido.
      let latido = null;
      let contadorLatidos = 0;
      if (typeof onAviso === "function" && Number(latidoMs) > 0) {
        latido = setInterval(() => {
          if (primerMs !== null) return;
          contadorLatidos += 1;
          const segs = contadorLatidos * Math.round(Number(latidoMs) / 1000);
          try { onAviso(`Pensando… (${segs}s)`); } catch { /* avisar nunca tumba el turno */ }
        }, Number(latidoMs));
        latido.unref?.();
      }
      const onDelta = (d, meta) => {
        if (!d || meta?.reasoning) return;
        if (primerMs === null) primerMs = Date.now() - t0;
        if (typeof onTextDelta !== "function") return;
        pendienteDelta += d;
        if (pendienteDelta.length >= 240) { vaciarDelta(); return; }
        if (!temporizadorDelta) temporizadorDelta = setTimeout(vaciarDelta, 120);
      };
      try {
        const mensajesProveedor = aMensajesProveedor(mensajes, perfil.imagenes || []);
        if (fronteraCache < 0) fronteraCache = mensajesProveedor.length - 1;
        const r = await callChat({
          apiBaseUrl: perfil.apiBaseUrl,
          apiKey: perfil.apiKey,
          model: perfil.model,
          messages: mensajesProveedor,
          cachePrefixEndIndex: fronteraCache,
          tools,
          signal: perfil.signal || undefined,
          fallbackProfiles: perfil.fallbackProfiles || [],
          refreshApiKey: perfil.refreshAccessToken || null,
          onUsageReport: perfil.onUsageReport || null,
          maxTokens: Number(maxTokens) > 0 ? Number(maxTokens) : 0,
          timeoutMs: TIMEOUT_INTENTO_MS,
          onTextDelta: onDelta,
          ...(typeof onAviso === "function" ? {
            onRetry: () => {
              if (avisoDado) return;
              avisoDado = true;
              try { onAviso("El modelo no respondió a tiempo; lo intento de nuevo…"); } catch { /* avisar nunca tumba el turno */ }
            },
          } : {}),
        });
        return { resp: r, primerMs, durMs: Date.now() - t0 };
      } finally {
        if (latido) { clearInterval(latido); latido = null; }
        vaciarDelta(true);
      }
    };
    const interpretar = (resp) => {
      const textoCrudo = String(resp?.content ?? resp?.text ?? "");
      let toolCalls = normalizarToolCalls(resp?.toolCalls || resp?.tool_calls);
      // Protocolo de texto: algunos modelos emiten la llamada como
      // marcado en el texto (p. ej. <tool_code>) en vez de toolCalls
      // nativas. Sin rescate, la llamada jamás se ejecuta y el
      // marcado crudo termina pintado en el chat como respuesta.
      if (!toolCalls.length && textoCrudo) {
        const deTexto = parseTextToolCalls(textoCrudo, { projectRoot });
        if (deTexto.length) toolCalls = normalizarToolCalls(deTexto);
      }
      // Registro de diagnóstico: la respuesta TAL COMO LLEGÓ,
      // antes de cualquier limpieza — qué emitió el modelo en
      // realidad cuando un turno «narra y no ejecuta».
      if (typeof onRespuestaCruda === "function") {
        try {
          onRespuestaCruda({
            textoCrudo: textoCrudo.slice(0, 30000),
            nEstructurales: (resp?.toolCalls || resp?.tool_calls || []).length,
            nFinales: toolCalls.length,
            finishReason: resp?.finishReason || resp?.finish_reason || null,
            parcial: resp?.partial === true || !!resp?.streamError,
          });
        } catch { /* registrar nunca tumba el turno */ }
      }
      return {
        // El texto que sigue SIEMPRE va limpio de marcado de
        // protocolo: ni al bucle ni a la vista llega XML de tools.
        texto: stripTextToolMarkup(textoCrudo),
        toolCalls,
        uso: { total: totalDeUso(resp?.usage) },
        // Parcial propagado: si el stream se cortó, la respuesta
        // es parcial y el turno debe declararlo, no presentarla
        // como completa (el adaptador viejo descartaba estas
        // banderas y un stream cortado pasaba por respuesta plena).
        parcial: resp?.partial === true || !!resp?.streamError,
        // Corte por tope de salida (finish_reason "length"): la
        // respuesta quedó a mitad de frase sin error de stream.
        // El bucle lo repara pidiendo la continuación una vez.
        cortadaPorTope: resp?.finishReason === "length" || resp?.finish_reason === "length",
      };
    };

    const primero = await intentar();
    let salida = interpretar(primero.resp);
    let tiempos = { primerDeltaMs: primero.primerMs, duracionMs: primero.durMs };
    // [v5.2.7 — corrección] Respuesta CORTADA y casi vacía en una
    // llamada SIN herramientas: no hay llamadas a medio escribir
    // que proteger (el riesgo que la guarda interna del proveedor
    // evita al no reintentar tras contenido) y 50 caracteres no son
    // una respuesta. Se pide UNA vez más, aquí, y se conserva la
    // mejor de las dos; el uso suma ambas, sin maquillar el costo.
    if (salida.parcial && !tools.length && salida.texto.trim().length < 200) {
      try {
        const segundo = await intentar();
        const salida2 = interpretar(segundo.resp);
        const usoTotal = { total: salida.uso.total + salida2.uso.total };
        tiempos = {
          primerDeltaMs: primero.primerMs !== null
            ? primero.primerMs
            : (segundo.primerMs !== null ? primero.durMs + segundo.primerMs : null),
          duracionMs: primero.durMs + segundo.durMs,
        };
        salida = (!salida2.parcial || salida2.texto.trim().length > salida.texto.trim().length)
          ? { ...salida2, uso: usoTotal }
          : { ...salida, uso: usoTotal };
      } catch { /* si el segundo intento cae, vale la parcial ya declarada */ }
    }
    // Tiempos medidos de la llamada (primer texto / duración):
    // el bucle los suma al desglose del turno.
    return { ...salida, tiempos };
  };
}

function crearEjecutarHerramienta({ execute, root, helpers, onActividad = null, onToolProgress = null }) {
  const readCache = new Map();
  // Narración en vivo del turno: cada herramienta ejecutada deja
  // UNA línea en la superficie por el canal de narración — la
  // espera deja de ser un «Trabajando…» mudo (reproche en vivo,
  // 2026-11-18: con un turno de más de un minuto la superficie
  // no explicaba qué se estaba haciendo). Narrar jamás tumba
  // una herramienta.
  const narrar = (nombreN, argsN, okN, resumenN) => {
    if (typeof onActividad !== "function") return;
    try {
      let destino = "";
      if (nombreN === "run_command" || nombreN === "build_project") destino = String(argsN?.command || "").trim().replace(/\s+/g, " ").slice(0, 70);
      else if (argsN?.path) destino = String(argsN.path).slice(0, 70);
      const lineasRes = String(resumenN || "").split("\n").map((l) => l.trim()).filter(Boolean);
      let detalle = lineasRes.find((l) => l.startsWith("Resultado:")) || lineasRes[0] || "";
      // Sanitizar si el detalle es JSON crudo o volcado de depuración interna
      if (detalle.startsWith("{") && (detalle.includes('"ok"') || detalle.includes('"snapshotId"') || detalle.includes('"path"'))) {
        detalle = okN ? "completado exitosamente" : "falló la operación";
      }
      onActividad(`${okN ? "✓" : "✗"} ${nombreN}${destino ? ` · ${destino}` : ""}${detalle ? ` — ${detalle.slice(0, 110)}` : ""}`);
    } catch { /* narrar nunca tumba el turno */ }
  };
  return async function ejecutarHerramienta(nombre, args) {
    // [FASE2-RUTA-UNICA] Detener también corta ENTRE el proveedor y
    // la herramienta: si la señal del turno ya abortó cuando el
    // modelo devuelve una llamada, la herramienta NO se ejecuta
    // (antes la señal solo llegaba a callChat y una escritura
    // devuelta tras el Detener se aplicaba igual). El resultado es
    // un rechazo declarado, no un silencio.
    if (helpers?.abortSignal?.aborted) {
      return { ok: false, resumen: "Turno detenido: la herramienta no se ejecutó." };
    }
    const normPath = String(args?.path || "").trim().replace(/\\/g, "/").toLowerCase();
    // [CORRECCION LECTURA — 2026-12-01] La cache de lectura se
    // llaveaba SOLO por ruta: toda relectura del mismo archivo
    // devolvia el primer resumen e ignoraba startLine/endLine, asi
    // que paginar un archivo era imposible en la ruta viva (el
    // agente veia siempre los mismos ~2000 caracteres y concluia
    // que el archivo estaba cortado — sesion VIOLETA, 2026-12-01).
    // La llave ahora incluye el rango pedido.
    const claveCacheLectura = normPath
      ? `${normPath}#${Math.max(1, Math.floor(Number(args?.startLine) || 1))}-${Math.max(0, Math.floor(Number(args?.endLine) || 0))}`
      : "";
    if (typeof onToolProgress === "function") {
      try {
        onToolProgress({
          phase: "tool",
          name: nombre,
          input: args || {},
          stage: "running",
          path: args?.path || args?.filePath || args?.command || "",
        });
      } catch { /* ignore */ }
    }
    if (nombre === "read_file" && normPath && readCache.has(claveCacheLectura)) {
      const cached = readCache.get(claveCacheLectura);
      narrar(nombre, args, true, `${cached.resumen} (desde caché de lectura)`);
      if (typeof onToolProgress === "function") {
        try {
          onToolProgress({
            phase: "tool",
            name: nombre,
            input: args || {},
            ok: true,
            stage: "done",
            path: args?.path || "",
            result: { ok: true, resumen: cached.resumen },
          });
        } catch { /* ignore */ }
      }
      return { ok: true, resumen: cached.resumen, cacheHit: true };
    }
    if (normPath && (nombre === "write_file" || nombre === "replace_in_file")) {
      for (const k of [...readCache.keys()]) if (k === normPath || k.startsWith(`${normPath}#`)) readCache.delete(k);
    }
    let r;
    try {
      r = await execute(nombre, args || {}, root, true, helpers || {});
    } catch (err) {
      const resumenErr = String(err?.message || err).slice(0, 300);
      narrar(nombre, args, false, resumenErr);
      if (typeof onToolProgress === "function") {
        try {
          onToolProgress({
            phase: "tool",
            name: nombre,
            input: args || {},
            ok: false,
            stage: "done",
            path: args?.path || args?.filePath || args?.command || "",
            error: resumenErr,
          });
        } catch { /* ignore */ }
      }
      return { ok: false, resumen: resumenErr };
    }
    const ok = r?.ok !== false;
    if (typeof onToolProgress === "function") {
      try {
        onToolProgress({
          phase: "tool",
          name: nombre,
          input: args || {},
          ok,
          stage: "done",
          path: args?.path || args?.filePath || args?.command || "",
          result: r,
        });
      } catch { /* ignore */ }
    }
    // Listados: el modelo recibe un texto determinista con los
    // conteos PRIMERO (no un JSON cortado a 2.000 caracteres del
    // que tenga que adivinar el total), y el dato estructurado
    // viaja aparte para que el bucle lo anote en los hechos.
    if (nombre === "list_files" && ok && r && typeof r === "object" && (Array.isArray(r.dirs) || Array.isArray(r.files))) {
      const dirs = Array.isArray(r.dirs) ? r.dirs : [];
      const files = Array.isArray(r.files) ? r.files : [];
      const totalDirs = Number.isFinite(r.totalDirs) ? r.totalDirs : dirs.length;
      const totalFiles = Number.isFinite(r.totalFiles) ? r.totalFiles : files.length;
      const truncado = r.truncated === true || totalDirs > dirs.length || totalFiles > files.length;
      const carpeta = String(r.path || args?.path || ".");
      const lineas = [`Carpeta ${carpeta}: ${totalDirs} carpetas, ${totalFiles} archivos.`];
      if (dirs.length) lineas.push(`Carpetas: ${dirs.join(", ")}`);
      if (files.length) lineas.push(`Archivos: ${files.join(", ")}`);
      if (truncado) {
        lineas.push(`Listado parcial: se muestran ${dirs.length + files.length} de ${totalDirs + totalFiles} elementos; hay más elementos de los mostrados.`);
      }
      if (typeof r.message === "string" && r.message) lineas.push(r.message);
      const resumenListado = lineas.join("\n").slice(0, 2000);
      narrar(nombre, args, ok, resumenListado);
      return {
        ok,
        resumen: resumenListado,
        listado: { path: carpeta, totalDirs, totalFiles, truncated: truncado },
      };
    }
    // MCP: el resultado de mcp_list_tools es un objeto grande
    // (servidores + herramientas con descripciones y esquemas).
    // El resumen generico de abajo lo JSON-ifica y lo corta a
    // 2.000 caracteres: la lista de herramientas queda FUERA del
    // corte y el modelo recibe solo la cabecera — sesion Buzzy
    // 2026-12-03: la herramienta corrio (pasos: 1 en el registro)
    // y el modelo, sin la lista a la vista, la invento de memoria
    // (describio otro producto). Aqui el modelo recibe un texto
    // determinista con TODAS las herramientas (nombre y primera
    // linea de la descripcion, sin esquemas), y mcp_invoke
    // conserva su resultado con un tope propio mayor. Ambos
    // regresan temprano, como el listado de archivos: el corte
    // generico no los re-amputa.
    if ((nombre === "mcp_list_tools" || nombre === "mcp_invoke") && r && typeof r === "object") {
      let resumenMcp = "";
      if (nombre === "mcp_list_tools") {
        const lineas = [];
        const servidores = Array.isArray(r.servers) ? r.servers : [];
        for (const s of servidores) {
          lineas.push(`Servidor MCP ${s.id || ""} (${s.url || s.transport || ""}) — ${s.runnable ? "ejecutable" : "no ejecutable"}`);
        }
        const herramientas = Array.isArray(r.tools) ? r.tools : [];
        lineas.push(`Herramientas disponibles (${herramientas.length}):`);
        for (const t of herramientas) {
          const desc = String(t.description || "").split("\n")[0].slice(0, 110);
          lineas.push(`- ${t.serverId || ""}/${t.name}${desc ? `: ${desc}` : ""}`);
        }
        if (Array.isArray(r.errors) && r.errors.length) lineas.push(`Errores: ${r.errors.join(" | ")}`);
        if (typeof r.message === "string" && r.message) lineas.push(r.message);
        resumenMcp = lineas.join("\n").slice(0, 6000);
      } else {
        try { resumenMcp = JSON.stringify(r).slice(0, 8000); } catch { resumenMcp = ok ? "ok" : "fallo"; }
      }
      narrar(nombre, args, ok, resumenMcp);
      return { ok, resumen: resumenMcp };
    }
    let resumen = "";
    let resumenEsComando = false;
    let resumenEsLectura = false;
    // [2026-11-18 — LA causa raíz del «falló run_command»] El
    // resumen genérico de abajo tomaba r.output (stdout) y NADA
    // más: el código de salida y stderr jamás llegaban al modelo,
    // y un comando fallido sin stdout le llegaba como la palabra
    // «fallo», sin causa. El modelo volaba ciego: no podía leer
    // el error ni cambiar de curso, reintentaba variaciones y el
    // turno moría (registro 2026-11-17: run_command ×2; registro
    // 2026-11-18: ×3 tras 51 pasos). Los comandos se resumen
    // aquí de forma determinista: resultado y código primero, el
    // error declarado, la COLA de stderr y la cola de stdout —
    // el mismo criterio que shapeToolPayload ya aplicaba en la
    // ruta vieja (stderr antes que output) y que esta costura
    // había perdido.
    if ((nombre === "run_command" || nombre === "build_project") && r && typeof r === "object" && !Array.isArray(r)) {
      const cola = (s, n) => { const t = String(s || "").trim(); return t.length > n ? `…${t.slice(-n)}` : t; };
      const lineasCmd = [];
      const cmdTxt = String(args?.command || r.command || "").trim().replace(/\s+/g, " ").slice(0, 160);
      if (cmdTxt) lineasCmd.push(`Comando: ${cmdTxt}`);
      if (r.timeout) lineasCmd.push("Resultado: superó el límite de tiempo y fue terminado.");
      else if (r.aborted) lineasCmd.push("Resultado: detenido por el usuario.");
      else if (ok) lineasCmd.push(`Resultado: OK (código ${r.code ?? 0}).`);
      else lineasCmd.push(`Resultado: FALLÓ (código de salida ${r.code ?? "desconocido"}).`);
      if (r.error && !/^Exit code\b/.test(String(r.error))) lineasCmd.push(`Error: ${String(r.error).slice(0, 300)}`);
      // [CORRECCIÓN SALIDA-COMANDO — 2026-12-01] El presupuesto
      // anterior (stderr 1100 / stdout 500 / total 2000) amputaba
      // el error verdadero de cualquier build largo: el agente
      // trabajaba ciego y daba vueltas (sesión AI ANALYTICS: el
      // error de TypeScript solo apareció cuando el usuario obligó
      // a redirigir la salida a build.log). En FALLO el presupuesto
      // crece (3000/3000, total 7000), el recorte se DECLARA con
      // sus cifras y la salida capturada completa se vuelca a
      // .editcore/ultima-salida-comando.log para que el agente
      // pueda leer el resto con read_file. En éxito se conserva
      // la dieta anterior: un comando que pasa no necesita más.
      const falloCmd = !ok || !!r.timeout || !!r.aborted;
      const TOPE_ERR = falloCmd ? 3000 : 1100;
      const TOPE_OUT = falloCmd ? 3000 : 500;
      const stderrCrudo = String(r.stderr || "").trim();
      const stdoutCrudo = String(r.output ?? r.stdout ?? "").trim();
      const errTxt = cola(stderrCrudo, TOPE_ERR);
      if (errTxt) {
        lineasCmd.push(`stderr:\n${errTxt}`);
        if (stderrCrudo.length > TOPE_ERR) lineasCmd.push(`(stderr recortado: se muestran los últimos ${TOPE_ERR} de ${stderrCrudo.length} caracteres)`);
      }
      const outTxt = cola(stdoutCrudo, TOPE_OUT);
      if (outTxt) {
        lineasCmd.push(`stdout:\n${outTxt}`);
        if (stdoutCrudo.length > TOPE_OUT) lineasCmd.push(`(stdout recortado: se muestran los últimos ${TOPE_OUT} de ${stdoutCrudo.length} caracteres)`);
      }
      if (falloCmd && (stderrCrudo.length > TOPE_ERR || stdoutCrudo.length > TOPE_OUT)) {
        try {
          const dirLog = path.join(path.resolve(root || "."), ".editcore");
          fs.mkdirSync(dirLog, { recursive: true });
          fs.writeFileSync(path.join(dirLog, "ultima-salida-comando.log"), `Comando: ${cmdTxt}\n\n--- stderr ---\n${stderrCrudo}\n\n--- stdout ---\n${stdoutCrudo}\n`);
          lineasCmd.push("Salida completa guardada en .editcore/ultima-salida-comando.log: léela con read_file si necesitas el resto.");
        } catch { /* el volcado nunca tumba el turno */ }
      }
      resumen = lineasCmd.join("\n").slice(0, falloCmd ? 7000 : 2000);
      resumenEsComando = true;
    }
    // [CORRECCION LECTURA — 2026-12-01] read_file se resumia por la
    // via generica: solo r.content recortado a 2000 caracteres, SIN
    // la nota de parcialidad ni el total de lineas que la propia
    // herramienta declara. El modelo no podia saber que el archivo
    // continuaba ni como seguir, y concluia que el archivo estaba
    // truncado (sesion VIOLETA: guion de 587 lineas «cortado» en la
    // Toma 3). Aqui el contenido viaja con su encabezado de rango y
    // su nota, con un tope coherente con el de la herramienta
    // (4000 de contenido + encabezado y nota).
    if (nombre === "read_file" && r && typeof r === "object" && typeof r.content === "string") {
      const cab = `Archivo: ${r.path || args?.path || ""} — lineas ${r.startLine ?? "?"}-${r.endLine ?? "?"} de ${r.totalLines ?? "?"} (${r.bytes ?? "?"} bytes).`;
      resumen = (cab + "\n" + r.content + (r.note ? `\n[${r.note}]` : "")).slice(0, 4400);
      resumenEsLectura = true;
    }
    if (!resumen) {
      if (nombre === "write_file") {
        resumen = ok
          ? (r?.bytes ? `Archivo escrito correctamente (${r.bytes} bytes).` : "Archivo escrito correctamente.")
          : `Error al escribir archivo: ${r?.error || "fallo"}`;
      } else if (nombre === "replace_in_file") {
        resumen = ok
          ? (r?.replacements ? `Cambios aplicados correctamente (${r.replacements} reemplazos).` : "Cambios aplicados correctamente.")
          : `Error al editar archivo: ${r?.error || "fallo"}`;
      } else if (typeof r === "string") resumen = r;
      else if (typeof r?.content === "string") resumen = r.content;
      else if (typeof r?.output === "string") resumen = r.output;
      else if (r?.error) resumen = String(r.error);
      else if (Array.isArray(r?.files)) resumen = r.files.map((f) => (typeof f === "string" ? f : f?.path || f?.name || "")).filter(Boolean).join("\n");
      else if (r && typeof r === "object") {
        if (r.ok !== false && (r.path || r.snapshotId || r.reviewQueued)) {
          let baseMsg = `Operación completada en ${r.path || args?.path || "archivo"}.`;
          if (r.syntaxWarning || r.selfHealHint) {
            baseMsg += `\n⚠️ ALERTA DE SINTAXIS (Autocorrección): ${r.syntaxWarning || ""}. ${r.selfHealHint || ""}`;
          }
          if (r.directionNote) {
            baseMsg += `\n${r.directionNote}`;
          }
          resumen = baseMsg;
        } else {
          try { resumen = JSON.stringify(r).slice(0, 2000); } catch { resumen = ok ? "ok" : "fallo"; }
        }
      }
    }
    if (!resumen) resumen = ok ? "ok" : "fallo";
    const creaArchivo = /^(write_file|replace_in_file|create_pdf|create_word|create_excel|create_csv)$/.test(nombre);
    let archivoAplicado = ok && creaArchivo && (r?.path || args?.path)
      ? String(r?.path || args.path)
      : undefined;
    // La ruta del entregable viaja RELATIVA al proyecto cuando
    // la herramienta devolvió la absoluta: es la forma que la
    // superficie usa para abrirlo (project:open-path la resuelve
    // contra la raíz) y la que el cierre debe nombrar.
    if (archivoAplicado && path.isAbsolute(archivoAplicado)) {
      const rel = path.relative(path.resolve(root || "."), path.resolve(archivoAplicado));
      if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
        archivoAplicado = rel.replace(/\\/g, "/");
      }
    }
    const archivoBytes = archivoAplicado && Number.isFinite(Number(r?.bytes)) ? Number(r.bytes) : undefined;
    // El resumen de un comando ya trae su propio tope (2000 en
    // éxito, 7000 en fallo): el corte genérico de 2000 no debe
    // re-amputarlo (corrección salida-comando, 2026-12-01).
    const resumenFinal = (resumenEsComando || resumenEsLectura) ? resumen : String(resumen).slice(0, 2000);
    if (nombre === "read_file" && ok && normPath) {
      readCache.set(claveCacheLectura, { resumen: resumenFinal });
    }
    narrar(nombre, args, ok, resumenFinal);
    return { ok, resumen: resumenFinal, archivoAplicado, archivoBytes };
  };
}

// [Rendimiento — juicio en vivo v5.2.7] El historial se acota por
// MENSAJES y por CARACTERES: el tope de 20 mensajes sin tope de
// tamaño dejaba pasar respuestas gigantes (una tabla forense de
// cientos de líneas) en CADA turno, y el proveedor tardaba minutos
// en generar sobre esa petición. Se conservan los mensajes más
// recientes hasta el tope de caracteres; un mensaje único que por
// sí solo lo supera entra recortado por la cola, con marca — el
// hilo no se pierde, el peso sí.
const HISTORIAL_MAX_MENSAJES = 20;
const HISTORIAL_MAX_CARACTERES = 32_000;

function seleccionarHistorial(crudo) {
  const limpios = (Array.isArray(crudo) ? crudo : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-HISTORIAL_MAX_MENSAJES);
  const elegidos = [];
  let total = 0;
  for (let i = limpios.length - 1; i >= 0; i--) {
    const m = limpios[i];
    if (total + m.content.length <= HISTORIAL_MAX_CARACTERES) {
      elegidos.unshift({ role: m.role, content: m.content });
      total += m.content.length;
      continue;
    }
    if (!elegidos.length) {
      const cola = m.content.slice(-HISTORIAL_MAX_CARACTERES);
      elegidos.unshift({ role: m.role, content: `[…recortado: el mensaje original era más largo]\n${cola}` });
    }
    break;
  }
  return elegidos;
}

// ============================================================
// [CORRECCIÓN 2 — auditoría 2026-11-24] DELEGACIÓN REAL EN EL
// KERNEL NEXUS. delegate_parallel / invoke_subagent ya no caen
// en el despachador viejo (tools.js → parallel-delegate con
// «especialistas» que no llamaban a ningún modelo): se traducen
// a tareas del motor nuevo/subagentes.js y corren como llamadas
// REALES al modelo del propio turno, en paralelo, cada una con
// su prompt de rol y solo sus herramientas. El resultado que
// vuelve al agente principal lleva la auditoría de entregas:
// quien no entregó informe queda nombrado y el paso marca
// ok:false — «sin informe» jamás se disfraza de «sin hallazgos».
// ============================================================
function traducirTareasDelegadas(nombre, args) {
  const { ROLES_SUBAGENTE } = require("./subagentes");
  const notas = [];
  const tareas = [];
  const crudas = nombre === "invoke_subagent"
    ? [{ role: args?.role, target: args?.target, question: args?.task || args?.question, patches: args?.patches }]
    : (Array.isArray(args?.tasks) ? args.tasks : []);
  for (const c of crudas) {
    let rol = String(c?.role || "explorer").trim().toLowerCase();
    if (rol === "implementer") rol = "writer"; // nombre heredado de la oferta vieja
    const def = ROLES_SUBAGENTE[rol];
    if (!def) {
      notas.push(`Tarea descartada: rol no reconocido «${c?.role || ""}». Roles reales: ${Object.keys(ROLES_SUBAGENTE).join(", ")}.`);
      continue;
    }
    const target = String(c?.target || ".").trim() || ".";
    let instruccion = String(c?.question || c?.task || "").trim()
      || "Analiza el ámbito asignado y entrega tu informe con evidencia.";
    instruccion += `\nÁmbito de trabajo: ${target} (dentro del proyecto abierto).`;
    if (Array.isArray(c?.patches) && c.patches.length) {
      instruccion += `\nParches explícitos a aplicar en tu ámbito: ${JSON.stringify(c.patches).slice(0, 3000)}`;
    }
    tareas.push({ id: `${rol}-${tareas.length + 1}`, rol, instruccion, herramientas: def.herramientas.slice() });
  }
  return { tareas, notas };
}

async function ejecutarDelegacionNexus(nombre, args, { llamarModelo, ejecutarHerramienta }) {
  const { delegar, delegacionCompleta, lineaAuditoria } = require("./subagentes");
  const { tareas, notas } = traducirTareasDelegadas(nombre, args || {});
  if (!tareas.length) {
    return {
      ok: false,
      resumen: ["La delegación no corrió: ninguna tarea válida.", ...notas].join("\n"),
    };
  }
  const resultados = await delegar(tareas, { llamarModelo, ejecutarHerramienta });
  const lineas = [lineaAuditoria(resultados), ...notas];
  for (const r of resultados) {
    lineas.push(r.entrego
      ? `\n[${r.rol}] Informe:\n${String(r.texto || "").slice(0, 3500)}`
      : `\n[${r.rol}] SIN INFORME (${r.motivoNoEntrega || "sin_informe"}): este frente NO entregó — no des por revisado lo que no se revisó.`);
  }
  return { ok: delegacionCompleta(resultados), resumen: lineas.join("\n").slice(0, 12000) };
}

async function manejarChatNuevo(input, deps = {}) {
  const textoCrudo = String(
    input?.message
    || (Array.isArray(input?.messages) && input.messages.length ? input.messages[input.messages.length - 1]?.content : "")
    || ""
  );

  const esNexus = String(input?.providerKey || "").toLowerCase() === "nexus"
    || String(input?.model || "").toLowerCase().includes("nexus")
    || String(input?.profile?.model || "").toLowerCase().includes("nexus");

  // VÍA RÁPIDA DE IDENTIDAD Y HABILIDADES (ADN SOBERANO DE EDITCORE NEXUS V5)
  // Las preguntas sobre qué modelo es, quién es o cuáles son sus habilidades
  // se responden instantáneamente (< 2ms) desde su ADN nativo, sin latencias ni sobrecarga.
  if (esNexus && esConsultaDeIdentidad(textoCrudo)) {
    return {
      ok: true,
      text: RESPUESTA_ADN_NEXUS_V5,
      vozOriginal: RESPUESTA_ADN_NEXUS_V5,
      detalle: "Identidad y capacidades oficiales despachadas instantáneamente desde el ADN nativo de EditCore Nexus v5.",
      cierreCorregida: false,
      kind: "CONVERSACION",
      steps: [],
      usage: { total_tokens: 0, kernel_nuevo: true },
      mutations: 0,
      archivos: []
    };
  }

  const callChat = deps.callChat || require("../provider").callChat;
  const toolsMod = deps.toolsMod || require("../tools");
  const execute = deps.execute || toolsMod.execute;
  const getToolDefinitions = deps.getToolDefinitions || toolsMod.getToolDefinitions;

  const definicionesCrudas = getToolDefinitions({ allowWrite: true, isFullAccess: true }) || [];
  // La dieta de descripciones (K1 de la v5.1.9) va EN EL CABLE:
  // mismo set y mismos esquemas, descripciones a primera frase.
  // El payload completo sin dietar medía 30.794 caracteres con las
  // 65 herramientas; dietado, 23.386. Era maquinaria del
  // orquestador viejo y el kernel nuevo la hereda aquí, en su
  // único punto de construcción de definiciones.
  const definicionesDietadas = typeof toolsMod.slimToolDefinitions === "function"
    ? toolsMod.slimToolDefinitions(definicionesCrudas)
    : definicionesCrudas;

  // [EDITCORE-V533] Poda dinámica intencional para modelos locales/Groq (Nexus):
  // Solo se ofrecen las herramientas relevantes para la tarea, evitando saturar tokens.
  let definiciones = definicionesDietadas;
  if (esNexus) {
    const CORE_NEXUS_TOOLS = new Set([
      "read_file", "write_file", "replace_in_file", "list_files", "run_command", "search_files",
      // [CORRECCIÓN 2 — auditoría 2026-11-24] Núcleo SIEMPRE
      // disponible, sin palabra mágica del usuario: delegar,
      // consultar el Cerebro y las skills es decisión del
      // AGENTE, no un truco que el usuario deba conocer. Antes
      // estas herramientas solo existían si el mensaje traía
      // «subagent|deleg|agente», «cerebro|memoria» o «skill»:
      // el agente principal no podía delegar ni recordar por
      // iniciativa propia, y delete/build/create/publish jamás
      // se ofrecían en Nexus contra la regla del producto
      // (todos los permisos, siempre).
      "delegate_parallel", "invoke_subagent",
      "search_brain", "list_skills", "read_skill",
      "delete_file", "build_project", "create_project", "publish_project",
    ]);
    // [ESTUDIO CINEDITCORE — 2026-12-02] Las herramientas del
    // estudio viajan en el nucleo SOLO cuando el proyecto abierto
    // es de cine (su marcador .editcore/cine.json): el director las
    // necesita todas para dirigir la produccion (orden de Luis:
    // EditCoreAI con TODAS las herramientas que necesite), y un
    // proyecto que no es de cine no paga su costo en la dieta del
    // modelo propio. Sin esto, la poda dejaba al director sin
    // estudio_anotar y el fotograma nunca llegaba a su tarjeta.
    try {
      const raizCine = String(input.projectRoot || "");
      if (raizCine && fs.existsSync(path.join(raizCine, ".editcore", "cine.json"))) {
        for (const n of [
          "estudio_estado", "estudio_contenido", "estudio_leer_guion",
          "estudio_cargar_guion", "estudio_guardar_biblia", "estudio_guardar_ajustes",
          "estudio_registrar_foto", "estudio_guardar_storyboard", "estudio_aprobar_storyboard",
          "estudio_anotar", "estudio_montar", "estudio_verificar_activos", "estudio_reparar_referencias",
          "estudio_componer_fotograma", "estudio_pase_identidad", "estudio_generar_planes", "estudio_desglosar_toma", "estudio_ajustar_clip", "estudio_cotizar", "estudio_autorizar", "estudio_ejecutar_escena", "estudio_generar_video_buzzy", "estudio_generar_video_local",
        ]) CORE_NEXUS_TOOLS.add(n);
      }
    } catch { /* sin marcador legible, la dieta queda como estaba */ }
    // [MCP EN EL CHAT — 2026-12-03] Las herramientas MCP viajan en
    // el nucleo SOLO cuando el proyecto declara servidores MCP
    // (.editcore/mcp.json o mcp.json en la raiz): sin servidores no
    // hay nada que invocar y la dieta no paga su costo; con
    // servidores (Buzzy en Violeta) el director debe poder listarlos
    // e invocarlos tambien con el modelo propio. Sin esta suma, la
    // poda las dejaba invisibles igual que paso con las del estudio.
    try {
      const raizMcp = String(input.projectRoot || "");
      if (raizMcp && (fs.existsSync(path.join(raizMcp, ".editcore", "mcp.json")) || fs.existsSync(path.join(raizMcp, "mcp.json")))) {
        CORE_NEXUS_TOOLS.add("mcp_list_tools");
        CORE_NEXUS_TOOLS.add("mcp_invoke");
      }
      // [CHAT GENERAL, 2026-12-04] Sin proyecto (el chat
      // general) la config que manda es la GLOBAL de la
      // app: si declara servidores, las herramientas MCP
      // viajan tambien ahi — Buzzy queda disponible en
      // todo chat, no solo en el proyecto que lo registro.
      if (!raizMcp && process.env.APPDATA) {
        const globalFile = path.join(process.env.APPDATA, "EditCoreAI", "mcp.json");
        if (fs.existsSync(globalFile)) {
          const cfg = JSON.parse(fs.readFileSync(globalFile, "utf8"));
          if (cfg && Array.isArray(cfg.servers) && cfg.servers.length > 0) {
            CORE_NEXUS_TOOLS.add("mcp_list_tools");
            CORE_NEXUS_TOOLS.add("mcp_invoke");
          }
        }
      }
    } catch { /* sin config legible, la dieta queda como estaba */ }
    const lowerTxt = (textoCrudo + " " + String(input.message || "")).toLowerCase();
    if (/mcp|buzzy/i.test(lowerTxt)) {
      CORE_NEXUS_TOOLS.add("mcp_list_tools");
      CORE_NEXUS_TOOLS.add("mcp_invoke");
    }
    if (/commit|git|push|branch|repo|diff|status/i.test(lowerTxt)) {
      CORE_NEXUS_TOOLS.add("git_status");
      CORE_NEXUS_TOOLS.add("git_diff");
      CORE_NEXUS_TOOLS.add("git_commit");
      CORE_NEXUS_TOOLS.add("git_push");
    }
    if (/pdf|word|excel|csv|document|informe|reporte/i.test(lowerTxt)) {
      CORE_NEXUS_TOOLS.add("read_pdf");
      CORE_NEXUS_TOOLS.add("create_pdf");
      CORE_NEXUS_TOOLS.add("create_word");
      CORE_NEXUS_TOOLS.add("create_excel");
      CORE_NEXUS_TOOLS.add("create_csv");
    }
    if (/preview|vista\s+previa|servidor|puerto/i.test(lowerTxt)) {
      CORE_NEXUS_TOOLS.add("start_preview");
      CORE_NEXUS_TOOLS.add("capture_preview_screenshot");
    }
    if (/env|secreto|clave|token/i.test(lowerTxt)) CORE_NEXUS_TOOLS.add("audit_env");
    if (/search|buscar|google|web|scrape|extraer|clon/i.test(lowerTxt)) {
      CORE_NEXUS_TOOLS.add("web_search");
      CORE_NEXUS_TOOLS.add("web_scrape");
      CORE_NEXUS_TOOLS.add("clone_web_page");
    }
    if (/image|foto|diseñ|visual|icono|logo/i.test(lowerTxt)) CORE_NEXUS_TOOLS.add("generate_image");
    if (/video|clip|mp4/i.test(lowerTxt)) CORE_NEXUS_TOOLS.add("generate_video");
    if (/database|base\s+de\s+datos|tabla|sql|migra/i.test(lowerTxt)) CORE_NEXUS_TOOLS.add("supabase_migrate");
    if (/scaffold|nuevo\s+proyecto|plantilla/i.test(lowerTxt)) CORE_NEXUS_TOOLS.add("scaffold_project");

    definiciones = definicionesDietadas.filter((d) => CORE_NEXUS_TOOLS.has(d?.function?.name));
  }
  const herramientasCompletas = definiciones.map((d) => d?.function?.name).filter(Boolean);

  const imagenesNormalizadas = (Array.isArray(input.images) ? input.images : [])
    .map((u) => (typeof u === "string" ? u : (u?.dataUrl || u?.url || "")))
    .filter((u) => typeof u === "string" && /^(data:|https?:\/\/)/.test(u));
  const hayImagenes = imagenesNormalizadas.length > 0;

  let meaiKey = "";
  try {
    const { resolveMeaiEnvKey } = require("../../meai-single-key");
    meaiKey = resolveMeaiEnvKey();
  } catch {}

  const usarMeaiVision = hayImagenes && Boolean(meaiKey);
  // [CORRECCIÓN 3 — NEXUS INDEPENDIENTE, decisión de Luis 2026-11-24]
  // Nexus V5 corre SOLO con el modelo propio servido en local
  // («editcore-nexus» en 127.0.0.1:11435). Groq sale de los turnos
  // de Nexus por completo: ni principal ni respaldos, haya o no
  // llave guardada — esta ruta ya no consulta resolverLlaveGroq
  // (la utilidad queda para otros usos, fuera de la ruta Nexus).
  // El destino local no es una degradación: es EL destino, y la
  // ruta lo declara destino="local", degradado=false. La única
  // salida externa que subsiste es la visión por ME AI cuando el
  // turno trae imágenes (el modelo propio aún no tiene visión;
  // excepción declarada, no un respaldo silencioso). El destino
  // se fuerza: ni un apiBaseUrl ni un modelo impuestos desde
  // fuera pueden sacar a Nexus de casa.
  const rutaNexus = esNexus
    ? {
        destino: usarMeaiVision ? "meai-vision" : "local",
        fuenteLlave: null,
        degradado: false,
        motivo: null,
      }
    : null;

  const respaldosDelTurno = Array.isArray(input.fallbackProfiles) ? input.fallbackProfiles : [];
  const perfil = {
    apiBaseUrl: usarMeaiVision
      ? "https://api.meai.cloud/v1"
      : (esNexus ? "http://127.0.0.1:11435/v1" : (input.apiBaseUrl || "http://127.0.0.1:11435/v1")),
    apiKey: usarMeaiVision
      ? meaiKey
      : (esNexus ? "" : (input.apiKey || "")),
    model: usarMeaiVision
      ? "glm-5.2"
      : (esNexus ? "editcore-nexus" : (input.model || "editcore-nexus-v5")),
    fallbackProfiles: esNexus
      ? respaldosDelTurno.filter((p) => !String(p?.apiBaseUrl || "").includes("api.groq.com"))
      : respaldosDelTurno,
    signal: input.helpers?.abortSignal || null,
    refreshAccessToken: input.helpers?.refreshAccessToken || null,
    // [MEDIDOR ADMIN, 2026-12-03] El reporte de uso viaja al
    // proveedor tal cual vino de main: si no hay costura, el
    // turno corre igual y simplemente no se mide.
    onUsageReport: typeof input.helpers?.onUsageReport === "function" ? input.helpers.onUsageReport : null,
    imagenes: imagenesNormalizadas,
  };
  // El texto enlatado del flujo de análisis («AUTORIZACION DE
  // EJECUCION (PROCEDE): …») SOLO lo produce la ruta autorizada
  // del renderer: su sola presencia ya es la autorización como
  // dato, aunque la bandera no hubiera llegado.
  const esEnlatado = /^\s*AUTORIZACION DE EJECUCION \(PROCEDE\)/.test(textoCrudo);
  const ejecucionAutorizada = input.planAuthorizedExecution === true || esEnlatado;
  // Mensaje efectivo: el enlatado NO llega al modelo. Trae un
  // plan guardado fuera de la conversación que secuestraba el
  // turno (en «sistemas contino» mandaba al agente a construir
  // sobre rental-equipment-saas cuando lo aprobado en el hilo
  // era otro SaaS en la raíz). La conversación manda: el modelo
  // recibe la orden de ejecutar lo acordado en el hilo, con la
  // petición original del usuario — la única parte del enlatado
  // que es suya — como referencia.
  let mensajeEfectivo = textoCrudo;
  const contextoPrevio = contextoDesdeHistorial(input.history || input.messages || []);
  const esPreguntaContinuacion = /^[?¿.!…\s]+$/.test(textoCrudo) || /^(?:y\s*\?|qu[eé]\s*pas[oó]|contin[uú]a|sigue|dale|avanza)\b/i.test(textoCrudo);
  const esContinuacionTrasAnuncio = esPreguntaContinuacion && (contextoPrevio.enEjecucion || contextoPrevio.respuestaAOferta);

  const esAprobacionCorta = !esEnlatado && Boolean(input.projectRoot) && (
    /^\s*(?:s[ií][,.]?\s*)?(?:procede|adelante|hazlo|dale|va|contin[uú]a|sigue|avanza|ejecuta|completa|termina)\b/i.test(textoCrudo)
    || /^\s*(?:s[ií]|ok|de acuerdo|perfecto|dale|va)[.!… ]*$/i.test(textoCrudo)
    || esContinuacionTrasAnuncio
  );
  if (esEnlatado) {
    const seccion = (re) => {
      const m = textoCrudo.match(re);
      return m ? m[1].trim() : "";
    };
    const tarea = seccion(/TAREA CONCRETA:\s*\n([\s\S]*?)(?:\n\n|$)/)
      || seccion(/SOLICITUD ORIGINAL \(sanitizada\):\s*\n([\s\S]*?)(?:\n\n|$)/);
    mensajeEfectivo = [
      "El usuario autorizó con «procede» lo acordado en esta conversación. Ejecuta AHORA con herramientas, en la raíz del proyecto abierto, lo propuesto y aprobado en los mensajes anteriores de este hilo; la conversación manda sobre cualquier plan guardado fuera de ella.",
      tarea ? `La petición original del usuario fue:\n${tarea}` : "",
    ].filter(Boolean).join("\n\n");
  } else if (esAprobacionCorta) {
    mensajeEfectivo = [
      textoCrudo,
      "[Instrucción de ejecución agéntica]: El usuario ha dado luz verde para proceder ('procede' o '?'). No repitas el informe anterior, no vuelvas a anunciar lo que harás en futuro ni te quedes en bucle de pasividad. Ejecuta AHORA MISMO con las herramientas reales (write_file, replace_in_file, run_command) el siguiente paso pendiente de mayor prioridad en el proyecto. Actúa ahora.",
    ].join("\n\n");
  }

  // La autorización fuerza ORDEN solo sobre lo que no es una
  // pregunta: si el clasificador dice CONVERSACION (pregunta o
  // conversación), el turno se responde como conversación
  // aunque el flag venga puesto — una pregunta no se
  // «ejecuta». El enlatado y la aprobación corta quedan fuera de esta guarda.
  const clasificacion = decidirTurno(
    mensajeEfectivo,
    contextoPrevio,
  );
  const fuerzaOrden = (ejecucionAutorizada || esAprobacionCorta)
    && (esEnlatado || esAprobacionCorta || clasificacion.carril !== "CONVERSACION");
  const carrilPrevisto = fuerzaOrden ? "ORDEN" : clasificacion.carril;
  // [CORRECCIÓN 4] Con el modelo propio, las definiciones viajan a dieta.
  const definicionesTurno = esNexus && !usarMeaiVision ? slimDefinicionesLocal(definiciones) : definiciones;
  const llamarModelo = crearLlamarModelo({
    callChat,
    perfil,
    definiciones: definicionesTurno,
    projectRoot: input.projectRoot || process.cwd(),
    onTextDelta: typeof deps.onTextDelta === "function" ? deps.onTextDelta : null,
    // Con proyecto abierto el tope de salida es el de ORDEN
    // (sin tope): el turno puede emitir llamadas a herramientas
    // grandes y un tope de «conversación» las truncaría a mitad
    // de JSON — la capacidad estructural manda también aquí.
    maxTokens: input.projectRoot ? 0 : (TOPE_SALIDA_POR_CARRIL[carrilPrevisto] || 0),
    onAviso: typeof deps.onAviso === "function" ? deps.onAviso : null,
    ...(Number(deps.latidoMs) > 0 ? { latidoMs: Number(deps.latidoMs) } : {}),
    onRespuestaCruda: typeof deps.onRespuestaCruda === "function" ? deps.onRespuestaCruda : null,
  });
  const ejecutarHerramientaBase = crearEjecutarHerramienta({
    execute,
    root: input.projectRoot || process.cwd(),
    helpers: input.helpers || {},
    onActividad: typeof deps.onActividad === "function" ? deps.onActividad : null,
    onToolProgress: typeof deps.onToolProgress === "function" ? deps.onToolProgress : null,
  });
  // [CORRECCIÓN 2] La delegación se intercepta AQUÍ, en el
  // kernel Nexus: los subagentes corren con el llamarModelo del
  // propio turno (su mismo ruteo ya corregido) y con el ejecutor
  // base para sus herramientas — sin delegación anidada: un
  // subagente no puede delegar.
  const ejecutarHerramienta = async (nombre, args) => {
    if (nombre === "delegate_parallel" || nombre === "invoke_subagent") {
      if (typeof deps.onActividad === "function") {
        try { deps.onActividad(`⇶ ${nombre} · subagentes trabajando en paralelo…`); } catch { /* narrar nunca tumba el turno */ }
      }
      return ejecutarDelegacionNexus(nombre, args || {}, { llamarModelo, ejecutarHerramienta: ejecutarHerramientaBase });
    }
    return ejecutarHerramientaBase(nombre, args);
  };

  const tMemoria = Date.now();
  const memoriaExtra = typeof deps.construirMemoria === "function" ? await deps.construirMemoria(input) : "";
  const memoriaMs = Date.now() - tMemoria;
  // [CORRECCIÓN 4] Dieta local: con el modelo propio, el sistema
  // es el compacto (SISTEMA_NEXUS_LOCAL), la memoria del Cerebro
  // viaja acotada y las skills NO se inyectan — se consultan con
  // list_skills/read_skill, que siguen ofrecidas. La visión (ME AI)
  // y los turnos que no son Nexus conservan el sistema completo.
  const esDietaLocal = esNexus && !usarMeaiVision;
  const bloqueSistema = esNexus ? (esDietaLocal ? SISTEMA_NEXUS_LOCAL : SISTEMA_NEXUS_V5) : SISTEMA_NUCLEO;
  const reglaVision = (perfil.imagenes && perfil.imagenes.length > 0) ? VISION_ACK_RULE : "";
  // [GUARDA DE CINE — 2026-12-03] La confabulacion probada
  // con el registro de turnos: el modelo negaba las
  // herramientas del estudio anclado en hilos donde alguna
  // vez no estuvieron, e «verificaba» de memoria un estado
  // que no era el del proyecto. La guarda lo fija como
  // hecho del turno, en ambos carriles: si el proyecto es
  // de cine (marcador) y las estudio_* estan ofrecidas en
  // este turno, el sistema lo declara y ordena leer el
  // estado con la herramienta, nunca reconstruirlo.
  let guardaCine = "";
  try {
    const raizGuarda = String(input.projectRoot || "");
    if (raizGuarda
      && herramientasCompletas.some((n) => typeof n === "string" && n.startsWith("estudio_"))
      && fs.existsSync(path.join(raizGuarda, ".editcore", "cine.json"))) {
      guardaCine = "[PROYECTO DE CINE — HECHOS DE ESTE TURNO] Este proyecto es una produccion de CineditCore y en ESTE turno SI tienes las herramientas del estudio (estudio_estado, estudio_contenido, estudio_componer_fotograma, estudio_pase_identidad y las demas estudio_*): estan en tu lista de herramientas de este turno aunque en turnos o hilos anteriores no estuvieran. Nunca afirmes que no las tienes sin mirar tu lista actual. El estado de la produccion se lee SOLO con estudio_estado o estudio_contenido en este turno: no lo reconstruyas desde el historial ni lo des por sabido; si no lo leiste en este turno, no lo conoces, y jamas presentes como verificado un estado que no salio de la herramienta.";
    }
  } catch { /* sin marcador legible, el turno va sin guarda */ }
  const memoria = [bloqueSistema, guardaCine, esDietaLocal ? String(memoriaExtra || "").slice(0, 800) : memoriaExtra, reglaVision, esDietaLocal ? "" : String(input.skillsPrompt || "")]
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join("\n\n");

  const historialCrudo = Array.isArray(input.history) ? input.history : (Array.isArray(input.messages) ? input.messages : []);
  const historial = seleccionarHistorial(historialCrudo);
  // [CORRECCIÓN 5 — 2026-11-26] El historial trae turnos YA
  // cerrados; el mensaje actual NO es un turno cerrado. Hay
  // llamadores que lo incluyen también como último mensaje del
  // historial (la interfaz lo recuerda antes de despachar) y
  // ejecutarTurno lo agrega otra vez: el modelo recibía el
  // encargo DOS veces seguidas como dos turnos de usuario.
  // Medido en vivo: prompt de 28 tokens contra 17 del encargo
  // simple, y el modelo propio respondía el artefacto
  // «- [] - []» en vez del bloque de herramienta — replicado
  // fuera de la app con el encargo duplicado (28 tokens y el
  // texto exacto). Invariante de esta costura: si el historial
  // TERMINA con el mensaje actual, esa copia sobra; el turno
  // lo agrega una sola vez. Un turno anterior idéntico pero
  // cerrado con respuesta del asistente NO se toca.
  while (historial.length
    && historial[historial.length - 1].role === "user"
    && historial[historial.length - 1].content === textoCrudo) {
    historial.pop();
  }

  // [CORRECCIÓN 9 — 2026-11-26] El turno abre con su PLAN,
  // compuesto desde el encargo (plan.js): un paso por frente o
  // por viñeta, pasos por intención, y el cierre del contrato
  // como último paso. Sustituye al eco enlatado «Requerimientos
  // analizados: <el texto del usuario> / Iniciando ejecución
  // técnica agéntica», que no decía qué haría el agente. Sin
  // plan componible no se anuncia nada: la actividad narra.
  if (typeof deps.onAviso === "function" && input.projectRoot) {
    const plan = componerPlanTurno({ texto: textoCrudo, conProyecto: true });
    if (plan) {
      try { deps.onAviso(plan); } catch { /* narrar nunca tumba el turno */ }
    }
  }

  const resultado = await ejecutarTurno({
    ...(fuerzaOrden ? { carrilForzado: "ORDEN" } : {}),
    // Capacidad estructural: hay proyecto abierto — el turno
    // ofrece el set completo de herramientas decida lo que
    // decida la forma del texto (ver turno.js).
    conHerramientas: Boolean(input.projectRoot),
    texto: mensajeEfectivo,
    llamarModelo,
    ejecutarHerramienta,
    herramientasCompletas,
    memoria,
    historial,
    memoriaMs,
    steeringQueue: input.steeringQueue || deps.steeringQueue || [],
  });
  const cierre = componerCierre({ resultado });

  if (esNexus) {
    try {
      const { registrarExperienciaNexus } = require("../../nexus-continuous-learner");
      registrarExperienciaNexus({
        prompt: textoCrudo,
        respuesta: cierre.voz || resultado.texto,
        kind: resultado.carril,
        steps: resultado.hechos?.pasos,
        archivos: resultado.hechos?.archivos,
        mutations: (resultado.hechos?.aplicados || []).length,
        verifiedSuccess: (resultado.hechos?.fallos || []).length === 0,
      });
    } catch { /* fire-and-forget */ }
  }

  return {
    ok: true,
    text: cierre.voz,
    vozOriginal: cierre.vozOriginal,
    detalle: cierre.detalle,
    cierreCorregida: cierre.corregida,
    kind: resultado.carril,
    steps: resultado.hechos.pasos,
    usage: { total_tokens: resultado.tokensUsados, kernel_nuevo: true },
    mutations: resultado.hechos.aplicados,
    // [ERRORES A LA VISTA, 2026-12-03] Los fallos del turno
    // viajan ESTRUCTURADOS hasta la superficie: la burbuja
    // los pinta como tarjeta de error legible (herramienta +
    // su mensaje real), no escondidos en la contabilidad.
    // Orden de Luis: un creador — y mañana un usuario — tiene
    // que poder LEER el error en el chat, sin excavar.
    fallos: (resultado.hechos?.fallos || []).map((f) => ({
      nombre: String(f?.nombre || "herramienta"),
      resumen: String(f?.resumen || "").replace(/\s+/g, " ").slice(0, 300),
    })),
    // Archivos entregables del turno: la superficie los pinta
    // en la burbuja como chips que abren el archivo con un clic.
    archivos: (resultado.hechos.archivos || []).map((a) => {
      const p = String(a?.path || "");
      const entrada = { path: p, nombre: p.split(/[\\/]/).filter(Boolean).pop() || p };
      if (Number.isFinite(a?.bytes)) entrada.bytes = a.bytes;
      return entrada;
    }),
    incomplete: resultado.presupuestoAgotado === true || resultado.respuestaParcial === true,
    // Desglose medido del turno (también va en el detalle de hechos).
    tiempos: resultado.tiempos || null,
    // [CORRECCIÓN 1] Ruta declarada del turno Nexus: destino,
    // fuente de la llave y degradación visible. El registro de
    // turnos (.editcore/turnos.jsonl) la anota en el fin de turno.
    ruta: rutaNexus,
    threadId: String(input.threadId || input.chatId || ""),
    runId: String(input.runId || ""),
    kernelNuevo: true,
  };
}

module.exports = { manejarChatNuevo, crearLlamarModelo, crearEjecutarHerramienta, normalizarToolCalls, aMensajesProveedor, totalDeUso, seleccionarHistorial, resolverLlaveGroq, TOPE_SALIDA_POR_CARRIL };
