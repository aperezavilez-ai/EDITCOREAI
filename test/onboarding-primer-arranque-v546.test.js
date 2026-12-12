"use strict";

// ============================================================
// BATERIA FASE 2 PASO 2 (v5.4.6) — PRIMER ARRANQUE DE UN
// EXTRAÑO. La guía solo avanza con hechos: sin marca es
// primer arranque; omitida o completada no vuelve; en curso
// reanuda en el paso que falta; la tarea exige el cambio
// comprobado en el disco de la copia del usuario. La sesión
// real NO se ejerce en esta VM: la decisión de cuenta se
// prueba con estados simulados y queda declarado.
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const raiz = path.join(__dirname, "..");
const guia = require("../runtime/first-run-onboarding");
const dirEjemplo = path.join(raiz, "ejemplo");

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ec-onb-"));
}

function hashArbol(dir, base = dir, salida = []) {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) hashArbol(ruta, base, salida);
    else if (entrada.isFile()) {
      const rel = path.relative(base, ruta).replace(/\\/g, "/");
      const hash = crypto.createHash("sha256").update(fs.readFileSync(ruta)).digest("hex");
      salida.push(`${rel}:${hash}`);
    }
  }
  return salida.sort();
}

function listarArchivos(dir, base = dir, salida = []) {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) listarArchivos(ruta, base, salida);
    else if (entrada.isFile()) salida.push(path.relative(base, ruta).replace(/\\/g, "/"));
  }
  return salida.sort();
}

function prepararEnTmp() {
  const userDataDir = tmp();
  const documentsDir = tmp();
  const estado = guia.prepararPrimerArranque({ userDataDir, origenEjemplo: dirEjemplo, documentsDir });
  return { userDataDir, documentsDir, estado };
}

test("ONB-1 deteccion: sin marca es primer arranque", () => {
  const userDataDir = tmp();
  assert.equal(guia.esPrimerArranque(userDataDir), true);
  const estado = guia.estadoGuia(userDataDir);
  assert.equal(estado.estado, "no_iniciado");
  assert.equal(estado.pasoActual, "cuenta");
});

test("ONB-2 preparar copia el ejemplo y deja la guia en curso", () => {
  const { estado } = prepararEnTmp();
  assert.equal(estado.estado, "en_curso");
  assert.equal(estado.primerArranque, false);
  assert.deepEqual(estado.pasos, { cuenta: false, ejemplo: false, tarea: false });
  assert.ok(estado.ejemploRuta && fs.existsSync(estado.ejemploRuta));
  for (const rel of ["index.html", "estilos.css", "app.js", "README.md", ".editcore/roadmap.json"]) {
    assert.ok(fs.existsSync(path.join(estado.ejemploRuta, rel)), `falta ${rel} en la copia`);
  }
  assert.equal(path.basename(estado.carpetaProyectos), "Proyectos");
});

test("ONB-3 la copia no muta la empaquetada ni se pisa al re-preparar", () => {
  const antes = hashArbol(dirEjemplo);
  const { userDataDir, documentsDir, estado } = prepararEnTmp();
  // El usuario edita SU copia; la empaquetada ni se entera.
  fs.appendFileSync(path.join(estado.ejemploRuta, "index.html"), "\n<!-- edicion del usuario -->\n");
  const otra = guia.prepararPrimerArranque({ userDataDir, origenEjemplo: dirEjemplo, documentsDir });
  assert.equal(otra.yaPreparado, true);
  const copia = fs.readFileSync(path.join(estado.ejemploRuta, "index.html"), "utf8");
  assert.match(copia, /edicion del usuario/);
  assert.deepEqual(hashArbol(dirEjemplo), antes);
});

test("ONB-4 omitir y completar apagan la guia para siempre", () => {
  const a = prepararEnTmp();
  assert.equal(guia.omitirGuia(a.userDataDir).ok, true);
  assert.equal(guia.estadoGuia(a.userDataDir).estado, "omitido");
  assert.equal(guia.estadoGuia(a.userDataDir).pasoActual, null);
  const b = prepararEnTmp();
  assert.equal(guia.completarGuia(b.userDataDir).ok, true);
  assert.equal(guia.estadoGuia(b.userDataDir).estado, "completado");
  assert.equal(guia.estadoGuia(b.userDataDir).pasoActual, null);
});

test("ONB-5 en curso reanuda en el paso que falta", () => {
  const { userDataDir } = prepararEnTmp();
  assert.equal(guia.marcarPaso(userDataDir, "cuenta").ok, true);
  assert.equal(guia.estadoGuia(userDataDir).pasoActual, "ejemplo");
  assert.equal(guia.marcarPaso(userDataDir, "ejemplo").ok, true);
  assert.equal(guia.estadoGuia(userDataDir).pasoActual, "tarea");
});

test("ONB-6 la tarea no avanza sin el cambio comprobado en disco", () => {
  const { userDataDir, estado } = prepararEnTmp();
  const antes = guia.marcarPaso(userDataDir, "tarea");
  assert.equal(antes.ok, false);
  assert.equal(antes.motivo, "tarea_sin_comprobar_en_disco");
  assert.equal(guia.verificarTarea(estado.ejemploRuta).aplicada, false);
  // El cambio real, como lo haría el agente sobre la copia:
  const rutaHtml = path.join(estado.ejemploRuta, "index.html");
  fs.writeFileSync(rutaHtml, fs.readFileSync(rutaHtml, "utf8").replace(guia.TAREA.titularOriginal, guia.TAREA.titularNuevo));
  const rutaCss = path.join(estado.ejemploRuta, "estilos.css");
  fs.writeFileSync(rutaCss, fs.readFileSync(rutaCss, "utf8").replace(guia.TAREA.colorOriginal, guia.TAREA.colorNuevo));
  assert.equal(guia.verificarTarea(estado.ejemploRuta).aplicada, true);
  assert.equal(guia.marcarPaso(userDataDir, "cuenta").ok, true);
  assert.equal(guia.marcarPaso(userDataDir, "ejemplo").ok, true);
  assert.equal(guia.marcarPaso(userDataDir, "tarea").ok, true);
  assert.equal(guia.estadoGuia(userDataDir).pasoActual, "cierre");
});

test("ONB-7 sesion simulada: la decision de cuenta exige sesion real", () => {
  assert.equal(guia.sesionVerificada(null), false);
  assert.equal(guia.sesionVerificada({ isAuthenticated: false, user: { id: "x" } }), false);
  assert.equal(guia.sesionVerificada({ isAuthenticated: true }), false);
  assert.equal(guia.sesionVerificada({ isAuthenticated: true, user: { id: "x" } }), true);
});

test("ONB-8 integridad del ejemplo: roadmap en el formato de la casa", () => {
  const roadmap = JSON.parse(fs.readFileSync(path.join(dirEjemplo, ".editcore", "roadmap.json"), "utf8"));
  assert.equal(roadmap.version, "1.0");
  for (const clave of ["project", "connections", "deployment", "history", "issues", "editcore"]) {
    assert.ok(clave in roadmap, `roadmap sin ${clave}`);
  }
  assert.match(roadmap.project.name, /Panadería/);
  assert.deepEqual(roadmap.project.stack, ["HTML", "CSS", "JavaScript"]);
  assert.equal(roadmap.connections.github.repo, null);
  assert.equal(roadmap.connections.vercel.linked, false);
  assert.equal(roadmap.connections.supabase.url, null);
  const html = fs.readFileSync(path.join(dirEjemplo, "index.html"), "utf8");
  assert.match(html, new RegExp(guia.TAREA.titularOriginal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(html, /fictici/i);
  const css = fs.readFileSync(path.join(dirEjemplo, "estilos.css"), "utf8");
  assert.ok(css.includes(`--color-principal: ${guia.TAREA.colorOriginal}`));
});

test("ONB-9 el ejemplo no trae rutas absolutas ni secretos", () => {
  const prohibido = [
    /[A-Za-z]:\\/, /PROGRAMAS IA/i, /\/home\//, /aperez/i, /\bapere\b/,
    /MEAI_API_KEY/, /sk-[A-Za-z0-9]{10,}/, /api[_-]?key\s*[:=]/i, /PRIVATE KEY/,
  ];
  for (const rel of listarArchivos(dirEjemplo)) {
    const texto = fs.readFileSync(path.join(dirEjemplo, rel), "utf8");
    for (const patron of prohibido) {
      assert.doesNotMatch(texto, patron, `${rel} contiene ${patron}`);
    }
  }
});

test("ONB-10 el roadmap se regenera si la copia lo pierde", () => {
  const { estado } = prepararEnTmp();
  fs.rmSync(path.join(estado.ejemploRuta, ".editcore", "roadmap.json"));
  const res = guia.asegurarRoadmapEjemplo(estado.ejemploRuta);
  assert.equal(res.regenerado, true);
  const roadmap = JSON.parse(fs.readFileSync(path.join(estado.ejemploRuta, ".editcore", "roadmap.json"), "utf8"));
  assert.equal(roadmap.version, "1.0");
  assert.ok(roadmap.project && roadmap.connections);
});

function patronARegex(patron) {
  let out = "^";
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i];
    if (c === "*") {
      if (patron[i + 1] === "*") {
        if (patron[i + 2] === "/") { out += "(?:.*/)?"; i += 2; }
        else { out += ".*"; i += 1; }
      } else {
        out += "[^/]*";
      }
    } else {
      out += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(out + "$");
}

test("ONB-11 el ejemplo entra en el empaquetado (build.files)", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(raiz, "package.json"), "utf8"));
  const patrones = pkg.build.files;
  assert.ok(patrones.includes("ejemplo/**/*"), "build.files debe incluir ejemplo/**/* explicitamente");
  const inclusiones = patrones.filter((p) => !p.startsWith("!")).map(patronARegex);
  const exclusiones = patrones.filter((p) => p.startsWith("!")).map((p) => patronARegex(p.slice(1)));
  for (const rel of listarArchivos(dirEjemplo)) {
    const ruta = `ejemplo/${rel}`;
    assert.ok(inclusiones.some((re) => re.test(ruta)), `${ruta} sin inclusion`);
    assert.ok(!exclusiones.some((re) => re.test(ruta)), `${ruta} cae en una exclusion`);
  }
});

test("ONB-12 costuras de la guia: preload, main y chat", () => {
  const preload = fs.readFileSync(path.join(raiz, "preload.js"), "utf8");
  assert.match(preload, /editcoreOnboarding/);
  assert.match(preload, /onboarding:estado/);
  const main = fs.readFileSync(path.join(raiz, "main.js"), "utf8");
  assert.match(main, /ipcMain\.handle\("onboarding:paso"/);
  assert.match(main, /sesionVerificada/);
  assert.match(main, /first-run-onboarding/);
  const chat = fs.readFileSync(path.join(raiz, "chat-home.js"), "utf8");
  const bloque = chat.slice(chat.indexOf("[FASE2-PASO2"), chat.indexOf("function bootMode()"));
  assert.match(bloque, /initOnboardingGuide/);
  assert.match(bloque, /Omitir la guía/);
  assert.match(bloque, /sendChatPrompt/);
  assert.match(bloque, /soy EditCore/);
  assert.doesNotMatch(bloque, /Luis/);
});

test("ONB-13 el escaner descubre el ejemplo copiado como cualquier proyecto", () => {
  const { estado } = prepararEnTmp();
  const { scanProject } = require("../runtime/ecosystem-scanner");
  const proyecto = scanProject(estado.ejemploRuta);
  assert.ok(proyecto, "el escaner no devolvio el proyecto");
  assert.equal(proyecto.hasRoadmap, true);
  assert.match(proyecto.roadmap.project.name, /Panadería/);
});
