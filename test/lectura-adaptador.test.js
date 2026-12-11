// Bateria de la CORRECCION LECTURA-ADAPTADOR (2026-12-01).
// En la ruta viva el agente no podia leer un archivo grande: el
// adaptador entregaba solo r.content recortado a 2000 caracteres,
// sin la nota de parcialidad ni el total de lineas, y su cache de
// lectura — llaveada solo por ruta — devolvia ese mismo resumen
// ante cualquier relectura, ignorando startLine. Paginar era
// imposible: el agente veia siempre el mismo pedazo inicial y
// concluia que el archivo estaba truncado (sesion del 2026-12-01: guion
// de 587 lineas «cortado» en la Toma 3; storyboard «leido» hasta
// la biblia). La correccion: el contenido viaja con encabezado de
// rango y nota (tope 4400), y la cache incluye el rango pedido.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { crearEjecutarHerramienta } = require("../runtime/tools/nuevo/adaptador");
const tools = require("../runtime/tools/tools");

// Despachador fiel a la via viva para read_file (tools.js:2362) y
// stub minimo para write_file (lo que importa es la limpieza de
// la cache, que ocurre en el adaptador antes de ejecutar).
const execute = async (name, args, root) => {
  if (name === "read_file") return tools.readFile(root, args.path, 4000, { startLine: args.startLine, endLine: args.endLine });
  if (name === "write_file") return { ok: true, path: args.path, bytes: 10 };
  throw new Error("herramienta no cubierta: " + name);
};

function proyectoConGuion() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lectura-adaptador-"));
  const lineas = [];
  for (let i = 1; i <= 600; i += 1) lineas.push(`Linea ${i} del guion de prueba, con texto suficiente para pesar.`);
  lineas[599] = "FIN.";
  fs.writeFileSync(path.join(tmp, "guion.md"), lineas.join("\n") + "\n", "utf8");
  return tmp;
}

test("L-1: la primera lectura declara rango, total y como seguir", async () => {
  const tmp = proyectoConGuion();
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r = await ejecutar("read_file", { path: "guion.md" });
  assert.equal(r.ok, true);
  assert.match(r.resumen, /l\u00edneas 1-\d+ de 600/, "el encabezado debe declarar el rango y el total");
  assert.ok(r.resumen.includes("Para seguir: read_file con startLine="), "la nota de continuacion debe llegar al modelo");
  assert.ok(r.resumen.includes("Linea 1 del guion"), "el contenido inicial debe llegar");
  assert.ok(!r.resumen.includes("FIN."), "la primera lectura no debe fingir cobertura total");
});

test("L-2: leer con startLine devuelve OTRO tramo, no la cache del primero", async () => {
  const tmp = proyectoConGuion();
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r1 = await ejecutar("read_file", { path: "guion.md" });
  const m = /startLine=(\d+)/.exec(r1.resumen);
  assert.ok(m, "la primera lectura debe indicar el siguiente startLine");
  const r2 = await ejecutar("read_file", { path: "guion.md", startLine: Number(m[1]) });
  assert.notEqual(r2.cacheHit, true, "un rango distinto no puede ser cache del primero");
  assert.notEqual(r2.resumen, r1.resumen, "el segundo tramo debe diferir del primero");
  assert.ok(r2.resumen.includes(`Linea ${m[1]} del guion`), "el segundo tramo debe empezar en la linea pedida");
});

test("L-3: paginando por las notas se cubre el archivo ENTERO hasta FIN.", async () => {
  const tmp = proyectoConGuion();
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  let r = await ejecutar("read_file", { path: "guion.md" });
  let lecturas = 1;
  while (!r.resumen.includes("FIN.") && lecturas <= 15) {
    const m = /startLine=(\d+)/.exec(r.resumen);
    assert.ok(m, `la lectura ${lecturas} debe indicar como seguir`);
    r = await ejecutar("read_file", { path: "guion.md", startLine: Number(m[1]) });
    lecturas += 1;
  }
  assert.ok(r.resumen.includes("FIN."), "la paginacion debe alcanzar la ultima linea");
  assert.match(r.resumen, /de 600/, "el tramo final debe declarar el total");
  assert.ok(lecturas > 2 && lecturas <= 15, `cobertura en ${lecturas} lecturas`);
});

test("L-4: repetir el MISMO rango si usa la cache (por rango)", async () => {
  const tmp = proyectoConGuion();
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  const r1 = await ejecutar("read_file", { path: "guion.md" });
  const r2 = await ejecutar("read_file", { path: "guion.md" });
  assert.equal(r2.cacheHit, true, "el mismo rango repetido debe servirse de cache");
  assert.equal(r2.resumen, r1.resumen);
});

test("L-5: escribir el archivo limpia su cache en todos los rangos", async () => {
  const tmp = proyectoConGuion();
  const ejecutar = crearEjecutarHerramienta({ execute, root: tmp, helpers: {} });
  await ejecutar("read_file", { path: "guion.md" });
  const enCache = await ejecutar("read_file", { path: "guion.md" });
  assert.equal(enCache.cacheHit, true);
  await ejecutar("write_file", { path: "guion.md", content: "nuevo" });
  const trasEscribir = await ejecutar("read_file", { path: "guion.md" });
  assert.notEqual(trasEscribir.cacheHit, true, "tras escribir, la cache de ese archivo debe estar limpia");
});
