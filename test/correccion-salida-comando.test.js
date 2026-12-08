// Bateria de la CORRECCION SALIDA-COMANDO (2026-12-01).
// El resumen de un comando fallido amputaba el error verdadero:
// stderr llegaba recortado a sus ultimos 1100 caracteres, stdout
// a 500 y el resumen total a 2000, sin declaracion ni respaldo.
// En la sesion real de AI ANALYTICS el agente no vio el error de
// TypeScript de un build largo hasta que el usuario lo obligo a
// redirigir la salida a un archivo. La correccion: en fallo el
// presupuesto crece (3000/3000, total 7000), el recorte se
// declara con cifras y la salida completa se vuelca a
// .editcore/ultima-salida-comando.log.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { crearEjecutarHerramienta } = require("../runtime/tools/nuevo/adaptador");

function proyectoTemporal() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "salida-comando-"));
}

test("A-1: en un build fallido largo, el error verdadero SI llega al resumen y la salida completa queda en el log", async () => {
  const tmp = proyectoTemporal();
  // El error real queda a 1500 caracteres del final de stderr:
  // fuera de la cola vieja de 1100, dentro de la nueva de 3000.
  const stderr = "warning temprano de Buffer que no importa\n"
    + "x".repeat(2500)
    + "\nERROR REAL: src/app/api/analyze/route.ts:144 - Expected 2 arguments, but got 1\n"
    + "y".repeat(1500);
  const stdout = "z".repeat(6000) + "\ncola de stdout";
  const execute = async () => ({ ok: false, code: 1, stderr, output: stdout });
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r = await ejecutar("run_command", { command: "npm run build" });
  assert.match(r.resumen, /FALLÓ/);
  assert.ok(r.resumen.includes("ERROR REAL: src/app/api/analyze/route.ts:144"), "el error verdadero no llego al resumen");
  assert.ok(r.resumen.includes("(stderr recortado:"), "el recorte no se declaro");
  assert.ok(r.resumen.includes(".editcore/ultima-salida-comando.log"), "no se anuncio el volcado completo");
  const log = fs.readFileSync(path.join(tmp, ".editcore", "ultima-salida-comando.log"), "utf8");
  assert.ok(log.includes("warning temprano de Buffer"), "el log no conserva la salida completa desde el inicio");
  assert.ok(log.includes("ERROR REAL"), "el log no contiene el error");
});

test("A-2: un comando exitoso corto conserva el resumen ligero, sin volcado ni notas de recorte", async () => {
  const tmp = proyectoTemporal();
  const execute = async () => ({ ok: true, code: 0, stderr: "", output: "todo bien" });
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r = await ejecutar("run_command", { command: "npm test" });
  assert.match(r.resumen, /Resultado: OK/);
  assert.ok(!r.resumen.includes("recortado"), "un exito corto no debe declarar recortes");
  assert.ok(!fs.existsSync(path.join(tmp, ".editcore", "ultima-salida-comando.log")), "un exito no debe volcar log");
});

test("A-3: un fallo corto muestra su error sin volcado innecesario", async () => {
  const tmp = proyectoTemporal();
  const execute = async () => ({ ok: false, code: 2, stderr: "Error puntual y completo", output: "" });
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r = await ejecutar("run_command", { command: "npm run build" });
  assert.ok(r.resumen.includes("Error puntual y completo"));
  assert.ok(!r.resumen.includes("ultima-salida-comando.log"), "si nada se recorto, no hay resto que volcar");
});
