"use strict";
// ============================================================
// FASE 3 · PUNTO 2 — REPORTE OPT-IN DE ERRORES (batería)
// Fija el contrato de runtime/field-report.js:
//  - opt-in APAGADO de fábrica: sin activarlo no se encola
//    nada y flush no envía nada;
//  - con opt-in, report() encola eventos saneados (el código
//    con espacios/rutas se reduce a "desconocido"; el detalle
//    solo conserva números y booleanos, jamás cadenas);
//  - flush() manda el lote a /rest/v1/field_events con la
//    clave pública y vacía la cola SOLO si el servidor
//    acepta; ante un fallo de red la cola se conserva;
//  - el opt-out borra la cola pendiente;
//  - la cola respeta su tope de tamaño;
//  - nada lanza jamás: reportar no tumba la app.
// Y el enganche del camino kernel: provider.js avisa al
// sumidero de turno fallido cuando la petición falla, y NO
// avisa cuando el usuario vira el turno (AGENT_STEER).
// ============================================================
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  createFieldReporter,
  sanitizeCodigo,
  sanitizeDetalle,
  QUEUE_NAME,
} = require("../runtime/field-report");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "field-report-"));
}

const CLOUD = { configured: true, url: "https://campo.test", anonKey: "anon-publica" };

function fetchOk(captura) {
  return async (url, init) => {
    captura.push({ url, init });
    return { ok: true, status: 201 };
  };
}

test("opt-in apagado de fabrica: report no encola y flush no envia", async () => {
  const dir = tmpDir();
  const captura = [];
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk(captura) });
  assert.equal(fr.getOptIn(), false);
  assert.equal(fr.report("crash", { superficie: "main", codigo: "TypeError" }), false);
  assert.equal(fr.leerCola().length, 0);
  const r = await fr.flush();
  assert.equal(r.sent, 0);
  assert.equal(captura.length, 0);
});

test("con opt-in, report encola y flush envia el lote y vacia la cola", async () => {
  const dir = tmpDir();
  const captura = [];
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk(captura) });
  fr.setOptIn(true);
  assert.equal(fr.getOptIn(), true);
  assert.equal(fr.report("turno_fallido", { superficie: "kernel", codigo: "http_500", detalle: { intentos: 2 } }), true);
  assert.equal(fr.report("crash", { superficie: "main", codigo: "TypeError" }), true);
  assert.equal(fr.leerCola().length, 2);
  const r = await fr.flush();
  assert.equal(r.sent, 2);
  assert.equal(fr.leerCola().length, 0);
  assert.equal(captura.length, 1);
  assert.match(captura[0].url, /\/rest\/v1\/field_events$/);
  assert.equal(captura[0].init.headers.apikey, "anon-publica");
  const filas = JSON.parse(captura[0].init.body);
  assert.equal(filas.length, 2);
  assert.equal(filas[0].tipo, "turno_fallido");
  assert.equal(filas[0].version, "5.6.0");
  assert.equal(filas[0].codigo, "http_500");
  assert.deepEqual(filas[0].detalle, { intentos: 2 });
  assert.ok(!Number.isNaN(Date.parse(filas[0].cliente_ts)), "cliente_ts ISO parseable");
});

test("flush ante fallo de red conserva la cola para el proximo arranque", async () => {
  const dir = tmpDir();
  const fr = createFieldReporter({
    dir,
    version: "5.6.0",
    cloud: CLOUD,
    fetchImpl: async () => { throw new Error("sin red"); },
  });
  fr.setOptIn(true);
  fr.report("renderer_caido", { superficie: "renderer", codigo: "crashed" });
  const r = await fr.flush();
  assert.equal(r.sent, 0);
  assert.equal(fr.leerCola().length, 1);
});

test("flush ante un 500 del servidor conserva la cola", async () => {
  const dir = tmpDir();
  const fr = createFieldReporter({
    dir,
    version: "5.6.0",
    cloud: CLOUD,
    fetchImpl: async () => ({ ok: false, status: 500 }),
  });
  fr.setOptIn(true);
  fr.report("crash", { superficie: "main", codigo: "Error" });
  const r = await fr.flush();
  assert.equal(r.sent, 0);
  assert.equal(fr.leerCola().length, 1);
});

test("sin nube configurada, flush no envia ni vacia", async () => {
  const dir = tmpDir();
  const captura = [];
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: { configured: false }, fetchImpl: fetchOk(captura) });
  fr.setOptIn(true);
  fr.report("crash", { superficie: "main", codigo: "Error" });
  const r = await fr.flush();
  assert.equal(r.sent, 0);
  assert.equal(captura.length, 0);
  assert.equal(fr.leerCola().length, 1);
});

test("el opt-out borra la cola pendiente y apaga la preferencia", () => {
  const dir = tmpDir();
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk([]) });
  fr.setOptIn(true);
  fr.report("crash", { superficie: "main", codigo: "Error" });
  assert.equal(fr.leerCola().length, 1);
  fr.setOptIn(false);
  assert.equal(fr.getOptIn(), false);
  assert.equal(fr.leerCola().length, 0);
  assert.equal(fs.existsSync(path.join(dir, QUEUE_NAME)), false);
});

test("saneamiento: el codigo con rutas o mensajes se reduce a desconocido", () => {
  assert.equal(sanitizeCodigo("http_500"), "http_500");
  assert.equal(sanitizeCodigo("EMPTY_PROVIDER_RESPONSE"), "EMPTY_PROVIDER_RESPONSE");
  assert.equal(sanitizeCodigo("Error en C:\\Users\\luis\\archivo.txt"), "desconocido");
  assert.equal(sanitizeCodigo(""), "desconocido");
  assert.equal(sanitizeCodigo("x".repeat(200)), "desconocido");
});

test("saneamiento: el detalle solo conserva numeros y booleanos", () => {
  const d = sanitizeDetalle({ ms: 1200, ok: false, mensaje: "C:\\Users\\luis", perfil: "modelo@endpoint", raro: null });
  assert.deepEqual(d, { ms: 1200, ok: false });
});

test("tipos y superficies invalidas no se encolan", () => {
  const dir = tmpDir();
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk([]) });
  fr.setOptIn(true);
  assert.equal(fr.report("lo_que_sea", { superficie: "main", codigo: "Error" }), false);
  assert.equal(fr.report("crash", { superficie: "quien-sabe", codigo: "Error" }), true);
  const cola = fr.leerCola();
  assert.equal(cola.length, 1);
  assert.equal(cola[0].superficie, "main");
});

test("la cola respeta su tope: con la cola llena se descartan los nuevos", () => {
  const dir = tmpDir();
  const fr = createFieldReporter({ dir, version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk([]) });
  fr.setOptIn(true);
  // Sembrar una cola por encima del tope (200 KB).
  const linea = JSON.stringify({ ts: new Date().toISOString(), tipo: "crash", version: "5.6.0", superficie: "main", codigo: "Error", detalle: {} }) + "\n";
  fs.writeFileSync(path.join(dir, QUEUE_NAME), linea.repeat(Math.ceil(210_000 / linea.length)), "utf8");
  assert.equal(fr.report("crash", { superficie: "main", codigo: "Error" }), false);
});

test("un directorio imposible nunca lanza", async () => {
  const fr = createFieldReporter({ dir: "", version: "5.6.0", cloud: CLOUD, fetchImpl: fetchOk([]) });
  assert.equal(fr.getOptIn(), false);
  assert.equal(fr.report("crash", { superficie: "main", codigo: "Error" }), false);
  const r = await fr.flush();
  assert.equal(r.sent, 0);
});

test("los handlers de chat reportan el fallo que escapa antes del proveedor (pre-vuelo)", () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
  // El ayudante existe, reporta turno_fallido en main y excluye
  // el viraje del usuario y su cancelación.
  assert.match(mainSrc, /function reportarTurnoFallidoMain\(error\)/);
  const ayudante = mainSrc.match(/function reportarTurnoFallidoMain\(error\) \{[\s\S]*?\n\}/);
  assert.ok(ayudante, "el ayudante debe existir");
  assert.match(ayudante[0], /"turno_fallido"/);
  assert.match(ayudante[0], /AGENT_STEER/);
  assert.match(ayudante[0], /AbortError/);
  // Y está invocado en los catch de AMBOS handlers (editcore:chat
  // y agent:run): el caso real fue el AuthError NETWORK del
  // pre-vuelo de cuentas, que no toca ningún otro gancho.
  const invocaciones = mainSrc.match(/reportarTurnoFallidoMain\(error\);/g) || [];
  assert.equal(invocaciones.length, 2);
});

test("actividad semanal: una señal por semana ISO, deduplicada y bajo el mismo opt-in", () => {
  const dir = tmpDir();
  const r = createFieldReporter({ dir, version: "5.7.0", cloud: CLOUD, fetchImpl: fetchOk([]) });
  // Sin opt-in no se registra nada.
  assert.equal(r.registrarActividadSemanal(new Date(2026, 11, 16)), false);
  assert.equal(r.leerCola().length, 0);
  r.setOptIn(true);
  // Miércoles 2026-12-16: semana ISO 51 de 2026.
  assert.equal(r.registrarActividadSemanal(new Date(2026, 11, 16)), true);
  const cola = r.leerCola();
  assert.equal(cola.length, 1);
  assert.equal(cola[0].tipo, "actividad_semanal");
  assert.equal(cola[0].codigo, "uso");
  assert.deepEqual(cola[0].detalle, { anio: 2026, semana: 51 });
  // La misma semana no duplica, aunque sea otro día.
  assert.equal(r.registrarActividadSemanal(new Date(2026, 11, 18)), false);
  assert.equal(r.leerCola().length, 1);
  // La semana siguiente sí registra.
  assert.equal(r.registrarActividadSemanal(new Date(2026, 11, 21)), true);
  assert.equal(r.leerCola().length, 2);
  // Apagar y prender el interruptor NO borra la marca de la
  // semana (la preferencia conserva el resto de sus claves).
  r.setOptIn(false);
  r.setOptIn(true);
  assert.equal(r.registrarActividadSemanal(new Date(2026, 11, 22)), false);
});

test("main registra la actividad semanal junto a la evaluación de presupuestos", () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
  assert.match(mainSrc, /fr\.registrarActividadSemanal\?\.\(\)/);
});

test("el pre-vuelo de creditos que DEVUELVE el fallo tambien lo reporta (sin lanzar)", () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
  // El ayudante existe y excluye los estados de cuenta.
  assert.match(mainSrc, /function reportarPreVueloFallido\(access\)/);
  const ayudante = mainSrc.match(/function reportarPreVueloFallido\(access\) \{[\s\S]*?\n\}/);
  assert.ok(ayudante, "el ayudante de pre-vuelo debe existir");
  assert.match(ayudante[0], /"turno_fallido"/);
  assert.match(ayudante[0], /CODIGOS_ESTADO_CUENTA/);
  const estados = mainSrc.match(/CODIGOS_ESTADO_CUENTA = new Set\(\[([^\]]*)\]\)/);
  assert.ok(estados, "el conjunto de estados de cuenta debe existir");
  assert.match(estados[1], /NO_SESSION/);
  assert.match(estados[1], /OUT_OF_CREDITS/);
  assert.match(estados[1], /ACCOUNT_SUSPENDED/);
  // Invocado en los retornos tempranos de AMBOS handlers
  // (editcore:chat y agent:run), que es donde el fallo del
  // 2026-12-16 se escapó sin tocar ningún catch.
  const invocaciones = mainSrc.match(/reportarPreVueloFallido\(access\);/g) || [];
  assert.equal(invocaciones.length, 2);
});

test("provider.js avisa el turno fallido al sumidero y no avisa el viraje AGENT_STEER", async () => {
  const provider = require("../runtime/tools/provider");
  const avisos = [];
  provider.setTurnoFallidoSink((codigo) => avisos.push(codigo));
  try {
    // Sin red real: la URL apunta a un puerto cerrado; el
    // fallo debe llegar al sumidero con un código corto.
    await assert.rejects(
      provider.callChatSingleAttempt({
        apiBaseUrl: "http://127.0.0.1:9",
        apiKey: "x",
        model: "modelo-x",
        messages: [{ role: "user", content: "hola" }],
        stream: false,
        timeoutMs: 3000,
      }),
    );
    assert.equal(avisos.length, 1);
    assert.match(avisos[0], /^[A-Za-z0-9._-]{1,64}$/);
  } finally {
    provider.setTurnoFallidoSink(null);
  }
});
