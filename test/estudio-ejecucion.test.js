// Bateria del EJECUTOR DE ESCENA (Fase 4, 2026-12-05): la
// produccion de una escena corre EN CODIGO, plano por plano
// y en orden — plan (gratis), fotograma, video — contra un
// fal falso y un Buzzy falso en el mismo servidor local.
//  EJ-1: en Ask sin autorizacion, el ejecutor se detiene en
//        la compuerta del primer paso pagado, con el plan
//        ya generado y CERO llamadas a los motores.
//  EJ-2: en Auto, la cadena completa corre y el clip queda
//        con fotograma y video en el disco.
//  EJ-3: un clip ya completo se omite sin llamar a nadie.
//  EJ-4: la herramienta esta cableada en las superficies.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const raizRepo = path.join(__dirname, "..");
const leer = (p) => fs.readFileSync(path.join(raizRepo, p), "utf8");
const estudio = require("../runtime/estudio-video");
const { ejecutarEscena } = require("../runtime/estudio-tools");

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082", "hex");
const VIDEO = Buffer.from("MP4-DE-JUGUETE-EJECUTOR");
const llamadas = { falPost: 0, falPrompts: [], mcp: [] };
let server;
let port;

function responderMcp(res, objeto) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(objeto) }] } }));
}

test.before(async () => {
  server = http.createServer((req, res) => {
    if (req.method === "PUT") { req.resume(); req.on("end", () => { res.writeHead(200); res.end("ok"); }); return; }
    if (req.method === "GET" && req.url.startsWith("/file.mp4")) { res.writeHead(200, { "Content-Type": "video/mp4" }); res.end(VIDEO); return; }
    if (req.method === "GET" && req.url === "/img.png") { res.writeHead(200, { "Content-Type": "image/png" }); res.end(PNG); return; }
    if (req.method === "GET" && req.url === "/status") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ status: "COMPLETED" })); return; }
    if (req.method === "GET" && req.url === "/response") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ images: [{ url: `http://127.0.0.1:${port}/img.png` }] })); return; }
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      let parsed = {};
      try { parsed = JSON.parse(body || "{}"); } catch { /* cuerpo vacio */ }
      if (parsed.jsonrpc) {
        const params = parsed.params || {};
        const args = params.arguments || {};
        llamadas.mcp.push(params.name);
        if (parsed.method === "tools/list") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } })); return; }
        if (params.name === "upload_file") {
          responderMcp(res, { uploads: [{ content_type: "image/png", expires_in_seconds: 900, file_name: args.filename || "foto.png", instructions: "PUT con curl -X PUT -H 'If-None-Match: *' -H 'Content-Type: image/png' --upload-file <ruta> <upload_url>", method: "PUT", upload_url: `http://127.0.0.1:${port}/put/${args.filename || "foto.png"}`, url: `http://127.0.0.1:${port}/file-service/${args.filename || "foto.png"}` }] });
        } else if (params.name === "confirm_file_upload") responderMcp(res, { ok: true });
        else if (params.name === "list_model") {
          const e = (id) => ({ id, output_modalities: ["video"], resolutions: ["720p"], aspect_ratios: ["9:16"], durations: [5, 10] });
          responderMcp(res, { models: [e("dreamina-seedance-2-0-fast-260128")] });
        } else if (params.name === "generate_video") responderMcp(res, { task_id: "gt_ej_ok", project_id: "falso" });
        else if (params.name === "get_task") responderMcp(res, { state: "TASK_STATE_SUCCEEDED", resources: [{ media_type: "video", url: `http://127.0.0.1:${port}/file.mp4` }], credits_used: 112 });
        else responderMcp(res, { ok: true });
        return;
      }
      llamadas.falPost += 1;
      llamadas.falPrompts.push(String(parsed.prompt || ""));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ request_id: "req-1", status_url: `http://127.0.0.1:${port}/status`, response_url: `http://127.0.0.1:${port}/response` }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});
test.after(() => server.close());

function proyecto(modo) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ejecutor-estudio-"));
  fs.mkdirSync(path.join(root, "public", "assets"), { recursive: true });
  fs.mkdirSync(path.join(root, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(root, "public", "assets", "retrato-javier.png"), PNG);
  fs.writeFileSync(path.join(root, "public", "assets", "placa-calle.jpg"), PNG);
  fs.writeFileSync(path.join(root, ".editcore", "video-gen.json"), JSON.stringify({ provider: "fal", apiKey: "llave-de-prueba", baseUrl: `http://127.0.0.1:${port}` }), "utf8");
  fs.writeFileSync(path.join(root, ".editcore", "mcp.json"), JSON.stringify({ servers: [{ id: "buzzy", transport: "http", url: `http://127.0.0.1:${port}/mcp`, headers: {}, allowedTools: [] }] }), "utf8");
  fs.writeFileSync(path.join(root, "guion-oficial.md"), "Toma 1. EXT. La calle - tarde\nJavier niño juega en la calle.\n", "utf8");
  const estado = {
    guion: { archivo: "guion-oficial.md", nombreOriginal: "V.md", cargadoEn: "2026-12-05T00:00:00.000Z", analisis: { lineas: 2, totalTomas: 1, tomas: [{ numero: 1, encabezado: "Toma 1. EXT. La calle - tarde", lineas: 2 }] } },
    biblia: [{ nombre: "Javier niño", retrato: "public/assets/retrato-javier.png", hoja: "", descripcion: "Protagonista", bloque: "10-year-old Mexican mestizo boy" }],
    locaciones: [{ nombre: "La calle", referencia: "public/assets/placa-calle.jpg", descripcion: "Calle del barrio", bloque: "quiet residential street" }],
    storyboard: { aprobado: true, aprobadoEn: null, clips: [{ id: "clip-1", toma: 1, prompt: "kids playing", descripcion: "Javier niño juega en la calle", fotograma: "", video: "", duracion: 10, modo: "DIRECTA" }] },
    ajustes: { calidad: "720p", formato: "9:16", ...(modo === "auto" ? { modoAutorizacion: "auto" } : {}) },
    paso: 4,
  };
  estudio.guardarEstado(root, estado);
  return root;
}

test("EJ-1: en Ask el ejecutor se detiene en la compuerta sin gastar", async () => {
  llamadas.falPost = 0; llamadas.mcp.length = 0;
  const root = proyecto("ask");
  const r = await ejecutarEscena(root, { toma: 1 }, { intervaloMs: 10, maxEsperaMs: 5000 });
  assert.equal(r.ok, false);
  assert.equal(r.detenidoEn.paso, "fotograma");
  assert.equal(r.detenidoEn.motivo, "compuerta");
  const estado = estudio.leerEstado(root);
  assert.ok(estado.storyboard.clips[0].plan, "el plan (gratis) si se genero antes de la compuerta");
  assert.equal(llamadas.falPost, 0, "fal no recibio ni una llamada");
  assert.equal(llamadas.mcp.length, 0, "Buzzy no recibio ni una llamada");
});

test("EJ-2: en Auto la cadena completa corre en orden y anota todo", async () => {
  const root = proyecto("auto");
  const r = await ejecutarEscena(root, { toma: 1 }, { intervaloMs: 10, maxEsperaMs: 5000 });
  assert.equal(r.ok, true, r.resumen);
  assert.equal(r.completada, true);
  const estado = estudio.leerEstado(root);
  const clip = estado.storyboard.clips[0];
  assert.equal(estudio.estadoEnDisco(root, clip.fotograma), "ok", "el fotograma quedo en el disco");
  assert.equal(estudio.estadoEnDisco(root, clip.video), "ok", "el video quedo en el disco");
  assert.equal(clip.ejecucion, undefined, "el marcador de avance se limpio al terminar");
});

test("EJ-3: un clip ya completo se omite sin llamar a los motores", async () => {
  llamadas.falPost = 0; llamadas.mcp.length = 0;
  const root = proyecto("auto");
  fs.writeFileSync(path.join(root, "public", "assets", "video-listo.mp4"), VIDEO);
  const estado = estudio.leerEstado(root);
  estado.storyboard.clips[0].video = "public/assets/video-listo.mp4";
  estado.storyboard.clips[0].fotograma = "public/assets/retrato-javier.png";
  estudio.guardarEstado(root, estado);
  const r = await ejecutarEscena(root, { toma: 1 }, { intervaloMs: 10, maxEsperaMs: 5000 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.omitidos, ["T01-C01"]);
  assert.equal(llamadas.falPost + llamadas.mcp.length, 0);
});

test("EJ-5: el ejecutor compone con el promptFotograma del plan, no con el resumen (correccion en vivo 2026-12-05)", async () => {
  llamadas.falPrompts.length = 0;
  const root = proyecto("auto");
  const r = await ejecutarEscena(root, { toma: 1 }, { intervaloMs: 10, maxEsperaMs: 5000 });
  assert.equal(r.ok, true, r.resumen);
  assert.ok(llamadas.falPrompts.some((p) => p.includes("kids playing")), `ninguna llamada a fal llevo el prompt de produccion del storyboard; prompts: ${llamadas.falPrompts.map((p) => p.slice(0, 60)).join(" | ")}`);
});

test("EJ-6: el canvas muestra el fotograma COMPLETO y el video se reproduce al pasar el cursor", () => {
  const css = leer("styles.css");
  const reglaImg = css.match(/\.nodo-media img \{[^}]*\}/)?.[0] || "";
  assert.ok(reglaImg.includes("object-fit: contain"), "el fotograma del nodo debe verse completo (contain), no recortado (cover)");
  const reglaVideo = css.match(/\.nodo-video \{[^}]*\}/)?.[0] || "";
  assert.ok(reglaVideo.includes("object-fit: contain"), "el video del nodo debe verse completo (contain)");
  const renderer = leer("renderer.js");
  assert.ok(renderer.includes("function videoHoverReproducir"), "sin el ayudante de hover");
  assert.ok(renderer.includes("videoHoverReproducir(v);"), "el nodo de video del canvas no usa el hover");
});

test("EJ-4: la ejecucion de escena esta cableada en las superficies", () => {
  assert.ok(leer("runtime/estudio-tools.js").includes('name: "estudio_ejecutar_escena"'), "sin registro en el dispatcher del estudio");
  assert.ok(leer("runtime/tools/tools.js").includes('case "estudio_ejecutar_escena"'), "sin case en tools.js");
  assert.ok(leer("runtime/tools/classify.js").includes('"estudio_ejecutar_escena"'), "fuera del clasificador");
  assert.ok(leer("runtime/tools/nuevo/adaptador.js").includes('"estudio_ejecutar_escena"'), "fuera de la compuerta Nexus");
});
