"use strict";
// ============================================================
// CORRECCIÓN v5.4.4 — GUARDA DE DOMINIOS CITADOS (2026-12-11)
//
// El fallo que replica, del juicio en vivo de Luis: el informe
// final citó dos veces un dominio corrompido inexistente
// («api.el servicio de IA.com») y el cierre lo publicó como si
// fuera un dato leído. Ninguna guarda contrastaba los
// identificadores que la voz cita contra lo que el turno
// realmente leyó.
//
// Contrato que esta batería exige:
//  D1. Un dominio presente en la evidencia del turno pasa
//      intacto: la voz no se toca y no hay línea de auditoría.
//  D2. Un dominio ausente de la evidencia queda sustituido
//      por la marca declarada y nombrado en el detalle:
//      «Dominio citado sin respaldo en lo leído este turno: X».
//  D3. Falsos positivos imposibles: «package.json», «v5.4.3»,
//      «next.config.js», «localhost», una IP y un correo no
//      disparan la guarda aunque la evidencia no los traiga.
//  D4. Sin corpus de evidencia la guarda NO actúa
//      (compatibilidad con llamadores viejos).
//  D5. El corpus cosido por el bucle (resultado.evidencia,
//      turno.js) llega solo al cierre: el dominio leído por
//      una herramienta pasa; el inventado se marca.
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");

const { componerCierre, extraerDominios } = require("../runtime/tools/nuevo/cierre");
const { ejecutarTurno } = require("../runtime/tools/nuevo/turno");

function resultadoBase(textoFinal, extra = {}) {
  return {
    carril: "CONSULTA",
    textoFinal,
    resumen: "Carril: CONSULTA · llamadas: 2 · tokens: 900",
    herramientasEjecutadas: 2,
    hechos: { aplicados: [], fallos: [], denegadas: [], pasos: [], listados: [], archivos: [] },
    ...extra,
  };
}

const CIERRE_CON_PREGUNTA = " ¿Quieres que aplique la corrección?";

test("D1: un dominio presente en la evidencia pasa intacto", () => {
  const voz = `El CSP conecta con https://api.anthropic.com y con el proyecto en ycftycizdgbboojfdtkz.supabase.co.${CIERRE_CON_PREGUNTA}`;
  const evidencia = "next.config.js: connect-src 'self' https://api.anthropic.com https://ycftycizdgbboojfdtkz.supabase.co";
  const c = componerCierre({ resultado: resultadoBase(voz), evidencia });
  assert.equal(c.voz, voz, "la voz respaldada no se toca");
  assert.doesNotMatch(c.detalle, /sin respaldo/, "sin línea de auditoría de dominios");
  assert.equal(c.corregida, false);
});

test("D2: el dominio corrompido del juicio queda marcado y nombrado", () => {
  const voz = `El servicio de IA vive en api.el servicio de IA.com y cobra por ese dominio.${CIERRE_CON_PREGUNTA}`;
  const evidencia = "La API del proveedor responde en https://api.meai.cloud/v1 con la llave del proyecto.";
  const c = componerCierre({ resultado: resultadoBase(voz), evidencia });
  assert.doesNotMatch(c.voz, /IA\.com/, "el dominio corrompido no llega al chat");
  assert.match(c.voz, /\[dominio citado sin respaldo\]/, "la cita queda sustituida por la marca declarada");
  assert.match(c.detalle, /Dominio citado sin respaldo en lo leído este turno: ia\.com/, "el detalle nombra el dominio sin respaldo");
  assert.equal(c.corregida, true, "la corrección queda declarada");
});

test("D3: falsos positivos: archivos, versiones, localhost, IPs y correos no disparan la guarda", () => {
  const voz = `Revisé package.json, next.config.js y schema.prisma en la v5.4.3; el panel local corre en localhost:8787, la pila en 127.0.0.1:55321 y el contacto es equipo@empresa.com.${CIERRE_CON_PREGUNTA}`;
  const evidencia = "Listado del proyecto: 12 archivos en la raíz.";
  const c = componerCierre({ resultado: resultadoBase(voz), evidencia });
  assert.equal(c.voz, voz, "ningún token legítimo se toca");
  assert.doesNotMatch(c.detalle, /sin respaldo/);
  assert.deepEqual(extraerDominios(voz), [], "el extractor no ve dominios en ese texto");
});

test("D4: sin corpus de evidencia la guarda no actúa", () => {
  const voz = `Todo pasa por api.dominio-inventado.com según el análisis.${CIERRE_CON_PREGUNTA}`;
  const c = componerCierre({ resultado: resultadoBase(voz) });
  assert.equal(c.voz, voz, "sin corpus no se marca nada: contrastar contra nada marcaría toda cita");
  assert.doesNotMatch(c.detalle, /sin respaldo/);
});

test("D5: el corpus cosido por el bucle (resultado.evidencia) alimenta la guarda sin tocar al llamador", async () => {
  // Turno real del bucle: lee un archivo cuyo contenido trae
  // el dominio bueno y cierra citando ese y uno inventado.
  let llamada = 0;
  const llamarModelo = async () => {
    llamada += 1;
    if (llamada === 1) {
      return { texto: "", toolCalls: [{ nombre: "read_file", args: { path: "next.config.js" } }], uso: { total: 120 } };
    }
    return {
      texto: `El CSP permite https://api.anthropic.com y también api.inventado-falso.com.${CIERRE_CON_PREGUNTA}`,
      toolCalls: [],
      uso: { total: 200 },
    };
  };
  const ejecutarHerramienta = async () => ({
    ok: true,
    resumen: "next.config.js\nconnect-src 'self' https://api.anthropic.com https://*.supabase.co",
  });
  const resultado = await ejecutarTurno({
    texto: "Revisa la configuración del proyecto",
    llamarModelo,
    ejecutarHerramienta,
    herramientasCompletas: ["read_file"],
    conHerramientas: true,
    carrilForzado: "ORDEN",
  });
  assert.match(String(resultado.evidencia || ""), /api\.anthropic\.com/, "el bucle cose la evidencia del turno");
  const c = componerCierre({ resultado });
  assert.match(c.voz, /api\.anthropic\.com/, "el dominio leído pasa intacto");
  assert.doesNotMatch(c.voz, /api\.inventado-falso\.com/, "el dominio inventado no llega al chat");
  assert.match(c.detalle, /Dominio citado sin respaldo en lo leído este turno: api\.inventado-falso\.com/);
});
