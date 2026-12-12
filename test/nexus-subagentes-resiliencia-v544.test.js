"use strict";
// ============================================================
// CORRECCIÓN v5.4.4 — RESILIENCIA DE SUBAGENTES (2026-12-11)
//
// El fallo que replica, del juicio en vivo de Luis: el agente
// delegó 4 frentes y los 4 expiraron (0/4 entregaron). Leyendo
// el mecanismo: UN solo intento por subagente con 60 s para
// todo (hasta 6 llamadas al modelo dentro del mismo
// presupuesto), sin reintento ni backoff en todo el camino, y
// al cortar por timeout la contabilidad reportaba 0 llamadas /
// 0 tokens aunque el subagente hubiera trabajado.
//
// Contrato que esta batería exige:
//  R1. Timeout en el intento 1 y entrega en el 2: entrego:true,
//      reintentos declarados en el resultado y en la auditoría.
//      El progreso del intento cortado (llamadas/tokens) se
//      suma a la contabilidad, no se pierde.
//  R2. Error del proveedor (502) dos veces y respuesta a la
//      tercera: entrega, con 3 invocaciones reales al proveedor.
//  R3. «sin_informe» NO se reintenta: 1 sola invocación.
//  R4. Fallo permanente: entrego:false tras agotar los
//      reintentos, con llamadas/tokens REALES (nunca 0/0).
//  R5. El timeout por defecto de producción es 120000 ms.
// El proveedor falso es GUIADO Y LENTO (cuelga, tarda, falla
// por guion): nada de stub instantáneo que oculte los timeouts.
// Las esperas entre reintentos se inyectan cortas por opciones
// ({esperaBaseMs}) sin dejar de probar el mecanismo real.
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");

const { delegar, lineaAuditoria, TIMEOUT_DEFECTO_MS } = require("../runtime/tools/nuevo/subagentes");

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const TAREA = { id: "explorer-1", rol: "explorer", instruccion: "Mapea la zona asignada.", herramientas: ["read_file"] };
const ejecutarHerramienta = async () => ({ ok: true, resumen: "contenido leído" });
const OPCIONES_RAPIDAS = { timeoutMs: 60, reintentos: 2, esperaBaseMs: 5 };

// Guion por invocación: cada entrada describe la respuesta de
// esa llamada al «proveedor» (índice global de invocaciones).
function proveedorGuionizado(guion) {
  const registro = { invocaciones: 0 };
  const llamarModelo = async () => {
    const paso = guion[Math.min(registro.invocaciones, guion.length - 1)];
    registro.invocaciones += 1;
    return paso();
  };
  return { llamarModelo, registro };
}

const respondeTexto = (texto, total = 100) => async () => {
  await dormir(5);
  return { texto, toolCalls: [], uso: { total } };
};
const pideHerramienta = async () => {
  await dormir(2);
  return { texto: "", toolCalls: [{ nombre: "read_file", args: { path: "a.txt" } }], uso: { total: 40 } };
};
const cuelga = async () => {
  await dormir(500); // muy por encima del timeout de la batería
  return { texto: "llegó tarde", toolCalls: [], uso: { total: 999 } };
};
const falla502 = async () => {
  await dormir(2);
  throw new Error("HTTP 502 Bad Gateway");
};

test("R1: timeout en el intento 1, entrega en el 2, con el progreso del intento cortado contado", async () => {
  // Intento 1: una llamada con herramienta (consume 40 tokens)
  // y la segunda llamada se cuelga -> timeout.
  // Intento 2: responde el informe a la primera.
  const { llamarModelo, registro } = proveedorGuionizado([pideHerramienta, cuelga, respondeTexto("Informe: la zona tiene 3 archivos clave.", 100)]);
  const [r] = await delegar([TAREA], { llamarModelo, ejecutarHerramienta, ...OPCIONES_RAPIDAS });
  assert.equal(r.entrego, true, "el frente debe entregar en el segundo intento");
  assert.equal(r.reintentos, 1, "debe declarar 1 reintento");
  assert.equal(r.llamadas, 2, `llamadas reales: 1 del intento cortado + 1 de la entrega (hubo ${r.llamadas})`);
  assert.equal(r.tokens, 140, `tokens reales acumulados: 40 + 100 (hubo ${r.tokens})`);
  assert.equal(registro.invocaciones, 3, "el proveedor vio 3 invocaciones (2 del intento cortado + 1 de la entrega)");
  assert.match(lineaAuditoria([r]), /explorer-1 entregó tras 1 reintento\(s\)/, "la auditoría nombra el reintento");
});

test("R2: el proveedor devuelve 502 dos veces y responde a la tercera: entrega", async () => {
  const { llamarModelo, registro } = proveedorGuionizado([falla502, falla502, respondeTexto("Informe tras dos 502.", 80)]);
  const [r] = await delegar([TAREA], { llamarModelo, ejecutarHerramienta, ...OPCIONES_RAPIDAS });
  assert.equal(r.entrego, true);
  assert.equal(r.reintentos, 2, "dos reintentos declarados");
  assert.equal(registro.invocaciones, 3, "tres invocaciones reales al proveedor");
  assert.match(lineaAuditoria([r]), /entregó tras 2 reintento\(s\)/);
});

test("R3: «sin_informe» NO se reintenta: una sola invocación", async () => {
  const { llamarModelo, registro } = proveedorGuionizado([respondeTexto("   ", 50)]);
  const [r] = await delegar([TAREA], { llamarModelo, ejecutarHerramienta, ...OPCIONES_RAPIDAS });
  assert.equal(r.entrego, false);
  assert.equal(r.motivoNoEntrega, "sin_informe");
  assert.equal(r.reintentos, 0, "sin_informe no entra al circuito de reintentos");
  assert.equal(registro.invocaciones, 1, "el proveedor se invocó UNA sola vez");
});

test("R4: fallo permanente por timeout: agota reintentos y reporta llamadas/tokens reales, no 0/0", async () => {
  // Cada intento: una llamada con herramienta (40 tokens) y la
  // segunda se cuelga. 3 intentos => 3 llamadas y 120 tokens
  // reales consumidos antes del corte final.
  const { llamarModelo } = proveedorGuionizado([pideHerramienta, cuelga, pideHerramienta, cuelga, pideHerramienta, cuelga]);
  const [r] = await delegar([TAREA], { llamarModelo, ejecutarHerramienta, ...OPCIONES_RAPIDAS });
  assert.equal(r.entrego, false);
  assert.equal(r.motivoNoEntrega, "timeout");
  assert.equal(r.reintentos, 2, "agotó los 2 reintentos");
  assert.equal(r.llamadas, 3, `cada intento consumió 1 llamada antes del corte (hubo ${r.llamadas})`);
  assert.equal(r.tokens, 120, `tokens reales: 3 intentos x 40 (hubo ${r.tokens})`);
  const auditoria = lineaAuditoria([r]);
  assert.match(auditoria, /agotó 2 reintento\(s\) sin entregar/, "la auditoría declara el agotamiento");
  assert.match(auditoria, /sin informe: explorer-1 \(timeout\)/, "el motivo queda nombrado");
});

test("R4b: error permanente del proveedor: agota reintentos y declara el detalle", async () => {
  const { llamarModelo, registro } = proveedorGuionizado([falla502]);
  const [r] = await delegar([TAREA], { llamarModelo, ejecutarHerramienta, ...OPCIONES_RAPIDAS });
  assert.equal(r.entrego, false);
  assert.equal(r.motivoNoEntrega, "error_proveedor");
  assert.match(String(r.detalle || ""), /502/, "el detalle del proveedor queda en el resultado");
  assert.equal(r.reintentos, 2);
  assert.equal(registro.invocaciones, 3, "3 intentos reales contra el proveedor caído");
});

test("R5: el timeout por defecto de producción es 120000 ms", () => {
  assert.equal(TIMEOUT_DEFECTO_MS, 120000);
});
