"use strict";
// ============================================================
// KERNEL NUEVO — SUBAGENTES REALES Y CARRIL PARALELO
// Un subagente es una llamada REAL al modelo, con su propio
// hilo, solo sus herramientas y un TIMEOUT POR TAREA: una
// tarea colgada no bloquea a las demás ni a la oleada (en el
// kernel viejo no había timeout por tarea y 6 subagentes
// pudieron no entregar nada sin que el cierre lo supiera).
// Entrega = informe en texto. Todo lo demás es NO entrega con
// motivo (timeout / error_proveedor / sin_informe), y la
// auditoría lo nombra por id: «sin informe» jamás se disfraza.
// El carril paralelo atiende al usuario MIENTRAS la tarea
// principal corre, sin compartir estado con ella: preguntas,
// dudas, propuestas y consultas se responden en su propio
// turno; una ORDEN no se atiende ahí — escribir en paralelo a
// una tarea que escribe es inseguro — y va a la cola, dicho.
// ============================================================
const { decidirTurno } = require("./despacho");
const { ejecutarTurno } = require("./turno");

const MAX_PASOS_SUBAGENTE = 6;
// [CORRECCIÓN v5.4.4 — 2026-12-11] El presupuesto por intento
// sube de 60 s a 120 s: un subagente puede hacer hasta 6
// llamadas al modelo y contra un proveedor lento 60 s no
// alcanzaban ni para la primera oleada (juicio en vivo
// 2026-12-11: 4 frentes delegados, 0/4 entregaron, todos por
// timeout o error transitorio del proveedor).
const TIMEOUT_DEFECTO_MS = 120000;
// Reintentos ante causas TRANSITORIAS (timeout del intento o
// error del proveedor: 502, corte de red): el fallo de un
// intento no es el fallo del frente. 2 reintentos = 3 intentos
// en total, con espera creciente entre intentos (base × 3^n:
// 3 s y 9 s con la base de producción). «sin_informe» NO se
// reintenta: el modelo respondió y no entregó — eso no lo
// arregla otra llamada idéntica.
const REINTENTOS_DEFECTO = 2;
const ESPERA_BASE_DEFECTO_MS = 3000;

// [CORRECCIÓN 2 — auditoría 2026-11-24] Roles REALES del motor:
// cada especialista es una llamada al modelo del turno con su
// prompt de rol y SOLO sus herramientas. Los roles de lectura
// no escriben jamás; devops/verifier pueden ejecutar comandos
// de validación (sin escribir archivos); writer es el único que
// escribe, acotado a su ámbito. Esto sustituye a los «especialistas»
// de runtime/tools/subagents/*, que no llamaban a ningún modelo.
const HERRAMIENTAS_LECTURA = ["read_file", "list_files", "search_files"];
const ROLES_SUBAGENTE = {
  explorer: {
    responsabilidad: "Mapear la estructura del ámbito asignado: carpetas, archivos clave y cómo se conectan. No opines sobre calidad: describe lo que hay, con rutas.",
    herramientas: HERRAMIENTAS_LECTURA,
  },
  analyst: {
    responsabilidad: "Analizar arquitectura y lógica del ámbito: cómo funciona, qué depende de qué, dónde están los riesgos de diseño. Cada afirmación con su evidencia (archivo y dato).",
    herramientas: HERRAMIENTAS_LECTURA,
  },
  security: {
    responsabilidad: "Auditoría de seguridad: credenciales o secretos quemados en código, archivos .env expuestos o versionados, configuraciones inseguras, superficies de ataque. Reporta solo hallazgos con evidencia (archivo y línea o patrón), nunca sospechas sin prueba.",
    herramientas: HERRAMIENTAS_LECTURA,
  },
  database: {
    responsabilidad: "Auditoría de datos: esquemas, migraciones, modelos Prisma/Drizzle/SQL, políticas RLS y conexiones. Verifica que el esquema declarado y el código que lo usa coincidan.",
    herramientas: HERRAMIENTAS_LECTURA,
  },
  ui_ux: {
    responsabilidad: "Inspección de interfaz: componentes, estilos, consistencia visual y accesibilidad del ámbito. Describe lo que el usuario realmente ve y dónde se rompe.",
    herramientas: HERRAMIENTAS_LECTURA,
  },
  devops: {
    responsabilidad: "Validación de operación: scripts de package.json, CI/CD, Docker y configuración de despliegue. Puedes EJECUTAR comandos de validación (nunca de despliegue ni destructivos) para comprobar, no para cambiar.",
    herramientas: [...HERRAMIENTAS_LECTURA, "run_command"],
  },
  verifier: {
    responsabilidad: "Verificación de integridad: sintaxis, JSON válido, coherencia entre lo declarado y lo real. Puedes EJECUTAR comandos de chequeo (node --check, tests acotados) y reportar su salida exacta.",
    herramientas: [...HERRAMIENTAS_LECTURA, "run_command"],
  },
  writer: {
    responsabilidad: "Implementar cambios acotados SOLO dentro del ámbito asignado, con las herramientas de escritura. Nada fuera de tu ámbito: si algo necesario vive fuera, repórtalo en tu informe en vez de tocarlo.",
    herramientas: [...HERRAMIENTAS_LECTURA, "write_file", "replace_in_file"],
  },
};

function herramientasParaRol(rol) {
  const def = ROLES_SUBAGENTE[String(rol || "").trim().toLowerCase()];
  return def ? def.herramientas.slice() : null;
}

function construirPromptSubagente(tarea, permitidas) {
  const listaHerramientas = permitidas.size ? [...permitidas].join(", ") : "ninguna (solo análisis)";
  const puedeEscribir = [...permitidas].some((h) => /write|replace|delete|create_/.test(h));

  const defRol = ROLES_SUBAGENTE[String(tarea.rol || "").trim().toLowerCase()];
  return `<subagente_editcore>
<rol>Subagente de EditCoreAI. Rol: ${tarea.rol}.</rol>
<responsabilidad>${defRol ? defRol.responsabilidad : "Trabajar exclusivamente en el encargo asignado."}</responsabilidad>
<coordinador>Tu único interlocutor es el Agente Coordinador de EditCoreAI. No hables directamente con el usuario final ni pidas datos sensibles.</coordinador>
<responsabilidad_unica>
Trabajar exclusivamente en el encargo asignado sin solaparte con otros agentes ni asumir funciones ajenas.
</responsabilidad_unica>
<limites>
- NUNCA te salgas del alcance asignado a tu rol: ${tarea.rol}.
- ${puedeEscribir ? "Aplica únicamente modificaciones atómicas autorizadas dentro del ámbito asignado." : "NUNCA intentes escribir, modificar ni eliminar archivos. Tu rol es estrictamente de lectura y diagnóstico."}
- NUNCA uses herramientas fuera de las autorizadas explícitamente en tu perfil.
- NUNCA inventes resultados, código ni rutas: todo hallazgo debe basarse en evidencia real obtenida de las herramientas.
</limites>
<herramientas_autorizadas>${listaHerramientas}</herramientas_autorizadas>
<control_de_calidad>
Un trabajo bien hecho exige: máxima concisión, certeza comprobada con herramientas y reporte sin divagaciones.
</control_de_calidad>
<entrega>
Trabaja solo en tu encargo y cierra con un informe breve y concreto (máximo 300 palabras): qué encontraste o qué aplicaste, con la evidencia.
</entrega>
</subagente_editcore>`;
}

async function correrSubagente(tarea, { llamarModelo, ejecutarHerramienta }, progreso) {
  const permitidas = new Set(Array.isArray(tarea.herramientas) ? tarea.herramientas : []);
  const systemPrompt = construirPromptSubagente(tarea, permitidas);
  const mensajes = [
    { role: "system", content: systemPrompt },
    { role: "user", content: String(tarea.instruccion || "") },
  ];
  let llamadas = 0;
  let tokens = 0;
  while (llamadas < MAX_PASOS_SUBAGENTE) {
    const resp = await llamarModelo({ mensajes, herramientas: [...permitidas] });
    llamadas += 1;
    tokens += Number(resp?.uso?.total || 0);
    // Contabilidad EN VIVO en el objeto compartido: si el
    // intento se corta por timeout, delegarUna lee de aquí lo
    // realmente consumido en vez de reportar 0/0.
    if (progreso) {
      progreso.llamadas = llamadas;
      progreso.tokens = tokens;
    }
    const pedidos = Array.isArray(resp?.toolCalls) ? resp.toolCalls : [];
    if (!pedidos.length) {
      const texto = String(resp?.texto || "").trim();
      return texto
        ? { entrego: true, texto, llamadas, tokens }
        : { entrego: false, motivoNoEntrega: "sin_informe", llamadas, tokens };
    }
    mensajes.push({ role: "assistant", toolCalls: pedidos });
    for (const pedido of pedidos) {
      const nombre = String(pedido?.nombre || "");
      if (!permitidas.has(nombre)) {
        mensajes.push({ role: "tool", nombre, content: "Herramienta no disponible para este subagente." });
        continue;
      }
      let r;
      try {
        r = await ejecutarHerramienta(nombre, pedido?.args || {});
      } catch (err) {
        r = { ok: false, resumen: String(err?.message || err).slice(0, 200) };
      }
      const resumenAcotado = String(r?.resumen || (r?.ok === false ? "fallo" : "ok")).slice(0, 1500);
      mensajes.push({ role: "tool", nombre, content: resumenAcotado });
    }
  }
  return { entrego: false, motivoNoEntrega: "sin_informe", llamadas, tokens };
}

const esperarMs = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

// Un intento: correrSubagente contra el reloj. El progreso del
// intento vive en un objeto propio que delegarUna fotografía al
// cortar: lo que el intento consumió queda contado aunque su
// promesa huérfana siga viva tras el timeout.
async function intentoSubagente(tarea, deps, timeoutMs, progreso) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error("timeout");
      e.codigo = "timeout";
      reject(e);
    }, timeoutMs);
  });
  try {
    return await Promise.race([correrSubagente(tarea, deps, progreso), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function delegarUna(tarea, deps, opciones = {}) {
  const timeoutMs = opciones.timeoutMs ?? TIMEOUT_DEFECTO_MS;
  const reintentosMax = Math.max(0, opciones.reintentos ?? REINTENTOS_DEFECTO);
  const esperaBaseMs = opciones.esperaBaseMs ?? ESPERA_BASE_DEFECTO_MS;
  let llamadasPrevias = 0;
  let tokensPrevios = 0;
  let reintentos = 0;
  for (;;) {
    const progreso = { llamadas: 0, tokens: 0 };
    try {
      const r = await intentoSubagente(tarea, deps, timeoutMs, progreso);
      // Entrega (o no-entrega DECLARADA por el propio modelo:
      // «sin_informe» vuelve como resultado, no como excepción,
      // y jamás entra al circuito de reintentos).
      return {
        id: tarea.id,
        rol: tarea.rol,
        ...r,
        llamadas: llamadasPrevias + r.llamadas,
        tokens: tokensPrevios + r.tokens,
        reintentos,
      };
    } catch (err) {
      // Lo consumido por el intento cortado se suma ANTES de
      // decidir: la contabilidad final nunca reporta 0/0 de un
      // subagente que sí trabajó.
      llamadasPrevias += progreso.llamadas;
      tokensPrevios += progreso.tokens;
      const esTimeout = err?.codigo === "timeout";
      const motivo = esTimeout ? "timeout" : "error_proveedor";
      if (reintentos < reintentosMax) {
        reintentos += 1;
        await esperarMs(esperaBaseMs * Math.pow(3, reintentos - 1));
        continue;
      }
      const resultado = {
        id: tarea.id,
        rol: tarea.rol,
        entrego: false,
        motivoNoEntrega: motivo,
        llamadas: llamadasPrevias,
        tokens: tokensPrevios,
        reintentos,
      };
      if (!esTimeout) resultado.detalle = String(err?.message || err).slice(0, 200);
      return resultado;
    }
  }
}

// Todas las tareas corren a la vez, cada una con su timeout y
// sus reintentos: ninguna espera a otra ni muere con otra.
// Opciones: timeoutMs por intento, reintentos (defecto 2) y
// esperaBaseMs entre reintentos (defecto 3000; las baterías
// inyectan esperas cortas sin dejar de probar el mecanismo).
async function delegar(tareas, { llamarModelo, ejecutarHerramienta, timeoutMs = TIMEOUT_DEFECTO_MS, reintentos = REINTENTOS_DEFECTO, esperaBaseMs = ESPERA_BASE_DEFECTO_MS } = {}) {
  const deps = { llamarModelo, ejecutarHerramienta };
  const opciones = { timeoutMs, reintentos, esperaBaseMs };
  return Promise.all((tareas || []).map((t) => delegarUna(t, deps, opciones)));
}

function delegacionCompleta(resultados) {
  return (resultados || []).every((r) => r.entrego === true);
}

function lineaAuditoria(resultados) {
  const rs = resultados || [];
  const entregaron = rs.filter((r) => r.entrego).length;
  let linea = `Subagentes: ${entregaron}/${rs.length} entregaron`;
  // Los reintentos se nombran tal como pasaron: una entrega
  // tras reintentar no se disfraza de entrega directa, y un
  // frente que agotó sus reintentos lo declara.
  const conReintentos = rs.filter((r) => (r.reintentos || 0) > 0);
  if (conReintentos.length) {
    linea += ` · reintentos: ${conReintentos.map((r) => (r.entrego
      ? `${r.id} entregó tras ${r.reintentos} reintento(s)`
      : `${r.id} agotó ${r.reintentos} reintento(s) sin entregar`)).join(", ")}`;
  }
  const faltantes = rs.filter((r) => !r.entrego);
  if (faltantes.length) {
    linea += ` · sin informe: ${faltantes.map((r) => `${r.id} (${r.motivoNoEntrega || "sin_informe"})`).join(", ")}`;
  }
  return linea;
}

// Carril paralelo: un turno independiente por llamada, sin
// estado compartido con la tarea principal.
async function atenderEnParalelo({ texto, llamarModelo, ejecutarHerramienta, memoria = "", historial = [] }) {
  const decision = decidirTurno(texto);
  if (decision.carril === "ORDEN") {
    return {
      atendido: false,
      motivo: "es_una_orden: va a la cola del turno principal; no se escribe en paralelo a una tarea en curso",
    };
  }
  const resultado = await ejecutarTurno({ texto, llamarModelo, ejecutarHerramienta, memoria, historial });
  return { atendido: true, resultado };
}

module.exports = { delegar, delegacionCompleta, lineaAuditoria, atenderEnParalelo, MAX_PASOS_SUBAGENTE, TIMEOUT_DEFECTO_MS, REINTENTOS_DEFECTO, ROLES_SUBAGENTE, herramientasParaRol };
