// Bateria del ESTUDIO DE VIDEO, ETAPA 1 (2026-12-01).
// Biblioteca de videos a nivel app + galeria reproducible con el
// servidor propio de preview + skill de serie con la regla de
// Luis: mostrar el storyboard y esperar aprobacion ANTES de
// gastar en generacion.
//  V-1: registrarVideo copia el MP4, el indice lo lista y la
//       galeria lo muestra con <video>.
//  V-2: generate_video (contra el ModelArk simulado) registra
//       el clip en la Biblioteca ademas de guardarlo en el
//       proyecto.
//  V-3: el servidor estatico de la app sirve la galeria y el
//       MP4 con su tipo correcto: el circuito de reproduccion
//       en el area del navegador queda probado.
//  V-4: la skill serie-video carga dentro del tope de cuerpo
//       y el emparejador la activa ante el pedido de una serie.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const biblioteca = require("../runtime/video-library");
const { generateVideo } = require("../runtime/image-gen");
const engine = require("../runtime/skills-engine");

function mp4Falso(dir) {
  const p = path.join(dir, "origen.mp4");
  fs.writeFileSync(p, Buffer.from("MP4-FALSO-ETAPA1"));
  return p;
}

test("V-1: registrar, listar y galeria con <video>", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "biblio-"));
  const lib = path.join(tmp, "Videos");
  const entrada = biblioteca.registrarVideo({
    dirBiblioteca: lib,
    origenAbsoluto: mp4Falso(tmp),
    prompt: "un dron sobre la ciudad",
    provider: "byteplus",
    model: "seedance-1-0-pro-fast-251015",
    duracionSeg: 5,
  });
  assert.ok(fs.existsSync(path.join(lib, entrada.archivo)), "el MP4 no se copio a la biblioteca");
  const lista = biblioteca.listarVideos(lib);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].prompt, "un dron sobre la ciudad");
  const galeria = fs.readFileSync(path.join(lib, "galeria.html"), "utf8");
  assert.ok(galeria.includes("<video"), "la galeria no trae reproductor");
  assert.ok(galeria.includes(entrada.archivo), "la galeria no apunta al MP4");
  assert.ok(galeria.includes("un dron sobre la ciudad"), "la galeria no muestra el prompt");
});

test("V-2: generate_video registra el clip en la Biblioteca", async (t) => {
  // ModelArk simulado, igual que en la bateria de Seedance.
  const state = { gets: 0 };
  const server = http.createServer((req, res) => {
    if (req.method === "POST") {
      req.resume();
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "cgt-etapa1" }));
      });
      return;
    }
    if (req.method === "GET" && req.url.includes("/tasks/")) {
      state.gets += 1;
      res.writeHead(200, { "content-type": "application/json" });
      if (state.gets < 2) res.end(JSON.stringify({ id: "cgt-etapa1", status: "running" }));
      else res.end(JSON.stringify({ id: "cgt-etapa1", status: "succeeded", content: { video_url: `http://127.0.0.1:${server.address().port}/v.mp4` } }));
      return;
    }
    if (req.url === "/v.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.end(Buffer.from("MP4-FALSO-ETAPA1"));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "etapa1-"));
  const proyecto = path.join(tmp, "proyecto");
  fs.mkdirSync(path.join(proyecto, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(proyecto, ".editcore", "video-gen.json"), JSON.stringify({ provider: "byteplus", baseUrl: base, apiKey: "llave-x" }));
  const lib = path.join(tmp, "Videos");
  const anterior = process.env.EDITCORE_VIDEO_LIBRARY_DIR;
  process.env.EDITCORE_VIDEO_LIBRARY_DIR = lib;
  try {
    const r = await generateVideo(proyecto, { prompt: "escena de prueba", duration: 5 });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
    assert.ok(r.biblioteca && r.biblioteca.archivo, "el resultado no declara registro en la biblioteca");
    assert.ok(fs.existsSync(path.join(lib, r.biblioteca.archivo)), "el clip no esta en la biblioteca");
    assert.equal(biblioteca.listarVideos(lib).length, 1);
  } finally {
    if (anterior === undefined) delete process.env.EDITCORE_VIDEO_LIBRARY_DIR;
    else process.env.EDITCORE_VIDEO_LIBRARY_DIR = anterior;
  }
});

test("V-3: el preview de la app sirve la galeria y el MP4", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "biblio-web-"));
  const lib = path.join(tmp, "Videos");
  const entrada = biblioteca.registrarVideo({
    dirBiblioteca: lib,
    origenAbsoluto: mp4Falso(tmp),
    prompt: "escena servida",
    provider: "byteplus",
    model: "seedance-1-0-pro-fast-251015",
    duracionSeg: 5,
  });
  const puerto = 18000 + Math.floor(Math.random() * 2000);
  const proc = spawn(process.execPath, [path.join(__dirname, "..", "static-preview-server.js"), lib, String(puerto), "galeria.html"], { stdio: "ignore" });
  t.after(() => proc.kill());
  const pedir = (ruta) => new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${puerto}${ruta}`, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, tipo: res.headers["content-type"] || "", cuerpo: Buffer.concat(chunks).toString("utf8") }));
    }).on("error", reject);
  });
  let galeria = null;
  for (let i = 0; i < 20 && !galeria; i += 1) {
    try { galeria = await pedir("/"); } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  assert.ok(galeria, "el servidor de preview no respondio");
  assert.equal(galeria.status, 200);
  assert.ok(galeria.cuerpo.includes("<video"), "la galeria servida no trae reproductor");
  const video = await pedir(`/${entrada.archivo}`);
  assert.equal(video.status, 200);
  assert.match(video.tipo, /video\/mp4/, "el MP4 no se sirve como video/mp4");
});

test("V-4: la skill de serie carga y el emparejador la activa", () => {
  const root = path.join(__dirname, "..");
  const raw = fs.readFileSync(path.join(root, "brain-seed", "skills", "serie-video", "SKILL.md"), "utf8");
  assert.ok(raw.length <= 8000, `la skill supera el tope de cuerpo: ${raw.length}`);
  assert.ok(raw.includes("NUNCA generes un clip pagado sin storyboard aprobado"), "falta la regla del storyboard aprobado");
  assert.ok(raw.includes("aspectRatio"), "la skill no ordena pasar el formato de la serie en cada llamada");
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), "serie-ud-"));
  const all = engine.listAllSkills({ projectRoot: root, userDataPath: ud });
  const m = engine.matchSkillsForPrompt("quiero crear una serie que tengo escrita en guion lo tengo en word", all).map((s) => s.name);
  assert.ok(m.includes("serie-video"), `la skill no activo: ${m.join(", ") || "(ninguna)"}`);
});
