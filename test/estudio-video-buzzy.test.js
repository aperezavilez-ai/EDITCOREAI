"use strict";
// Bateria VIDEO-BUZZY (2026-12-03): estudio_generar_video_buzzy
// hace el protocolo de Buzzy EN CODIGO (la orden de Luis: el
// director resuelve todo y entrega el proyecto final; nadie
// improvisa campos, modelos ni subidas). Un servidor MCP falso
// en 127.0.0.1 hace de Buzzy y graba cada llamada; el proyecto
// temporal trae un clip con fotograma real en el disco. Se
// verifica la cadena completa sin gastar un credito: subida en
// tres pasos con los bytes exactos, generate_video con
// image_urls apuntando al CDN confirmado y los valores del
// catalogo, sondeo hasta SUCCEEDED, MP4 descargado al proyecto
// y anotado en el clip.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const estudio = require("../runtime/estudio-video");
const { ejecutarVideoBuzzy, candidatosModelosBuzzy } = require("../runtime/estudio-tools");

const FOTO_BYTES = Buffer.alloc(4321, 7);
const VIDEO_BYTES = Buffer.from("MP4-DE-JUGUETE-BUZZY");
let server;
let port;
let raiz = "";
let llamadas = [];
let putBytes = -1;
let putHeaders = { contentType: "", ifNoneMatch: "" };
let getTaskVeces = 0;

function responderMcp(req, res, objeto) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(objeto) }] } }));
}

test.before(async () => {
  server = http.createServer((req, res) => {
    if (req.method === "PUT") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        putBytes = Buffer.concat(chunks).length;
        putHeaders = { contentType: req.headers["content-type"] || "", ifNoneMatch: req.headers["if-none-match"] || "" };
        if (req.url.includes("falla")) { res.writeHead(500); res.end("error de mentira"); return; }
        // Como R2 con la firma real: sin las dos cabeceras que
        // la firma cubre, la subida se rechaza con 403.
        if (putHeaders.contentType !== "image/png" || putHeaders.ifNoneMatch !== "*") { res.writeHead(403); res.end("SignatureDoesNotMatch"); return; }
        res.writeHead(200); res.end("ok");
      });
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/file.mp4")) {
      res.writeHead(200, { "Content-Type": "video/mp4" });
      res.end(VIDEO_BYTES);
      return;
    }
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { /* cuerpo vacio */ }
      const params = parsed.params || {};
      const args = params.arguments || {};
      llamadas.push({ method: parsed.method, tool: params.name, args });
      if (parsed.method === "tools/list") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }));
        return;
      }
      if (params.name === "upload_file") {
        // La forma REAL de la respuesta, leida cruda en vivo
        // el 2026-12-03: un arreglo "uploads" con el item, y
        // el item trae las instructions con las cabeceras que
        // la firma cubre (Content-Type e If-None-Match).
        const nombre = args.filename || "foto.png";
        responderMcp(req, res, {
          uploads: [{
            content_type: "image/png",
            expires_in_seconds: 900,
            file_name: nombre,
            instructions: "PUT con curl -X PUT -H 'If-None-Match: *' -H 'Content-Type: image/png' --upload-file <ruta> <upload_url>",
            method: "PUT",
            upload_url: `http://127.0.0.1:${port}/put/${nombre}`,
            url: `http://127.0.0.1:${port}/file-service/${nombre}`,
          }],
        });
      } else if (params.name === "confirm_file_upload") {
        responderMcp(req, res, { ok: true });
      } else if (params.name === "list_model") {
        const entrada = (id) => ({ id, output_modalities: ["video"], resolutions: ["720p", "1080p"], aspect_ratios: ["9:16", "16:9"], durations: [5, 10] });
        responderMcp(req, res, {
          models: [entrada("dreamina-seedance-2-0-260128"), entrada("dreamina-seedance-2-0-fast-260128"), entrada("dreamina-seedance-2-0-mini-260615"), entrada("Seedance 2.5")],
        });
      } else if (params.name === "generate_video") {
        // El fast es rechazado por el plan (sin costo, como el
        // 2026-12-03 en vivo) y el mini si genera: la bateria
        // ejercita la caida al siguiente candidato.
        if (args.model === "dreamina-seedance-2-0-fast-260128") responderMcp(req, res, { task_id: "gt_fast_fail", project_id: "proyecto-falso" });
        else if (args.model === "Seedance 2.5") responderMcp(req, res, { task_id: "gt_25_ok", project_id: "proyecto-falso" });
        else responderMcp(req, res, { task_id: "gt_mini_ok", project_id: "proyecto-falso" });
      } else if (params.name === "get_task") {
        if (args.task_id === "gt_25_ok") {
          responderMcp(req, res, { state: "TASK_STATE_SUCCEEDED", resources: [{ media_type: "video", url: `http://127.0.0.1:${port}/file.mp4` }], credits_used: 220 });
        } else if (args.task_id === "gt_fast_fail") {
          responderMcp(req, res, {
            state: "TASK_STATE_FAILED",
            resources: [{ type: "video", status: "error", reason: "Generation request rejected before submission for model dreamina-seedance-2-0-fast-260128:\n- resolution: resolution \"720p\" of model \"dreamina-seedance-2-0-fast-260128\" is not available on the user's current plan; choose another resolution or model, or ask the user to upgrade their plan\nNothing was generated and no credits were used." }],
            failed_reasons: ["Generation request rejected before submission"],
          });
        } else {
          getTaskVeces++;
          if (getTaskVeces < 2) responderMcp(req, res, { state: "TASK_STATE_RUNNING" });
          else responderMcp(req, res, { state: "TASK_STATE_SUCCEEDED", resources: [{ media_type: "video", url: `http://127.0.0.1:${port}/file.mp4` }], credits_used: 112 });
        }
      } else {
        responderMcp(req, res, { ok: true });
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;

  raiz = fs.mkdtempSync(path.join(os.tmpdir(), "video-buzzy-"));
  fs.mkdirSync(path.join(raiz, "public", "assets"), { recursive: true });
  fs.writeFileSync(path.join(raiz, "public", "assets", "foto.png"), FOTO_BYTES);
  const estado = estudio.leerEstado(raiz);
  estado.ajustes = { ...estado.ajustes, formato: "9:16", calidad: "720p", duracion: 5, modoAutorizacion: "auto" };
  estado.storyboard = {
    aprobado: true,
    clips: [{ id: "T01-C01", descripcion: "Javier nino camina por la calle con otros ninos", duracion: 5, fotograma: "public/assets/foto.png", video: "" }],
  };
  estudio.guardarEstado(raiz, estado);
  fs.mkdirSync(path.join(raiz, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(raiz, ".editcore", "mcp.json"), JSON.stringify({
    enabled: true,
    servers: [{ id: "buzzy", name: "Buzzy", transport: "http", url: `http://127.0.0.1:${port}/mcp`, headers: {}, allowedTools: [] }],
  }), "utf8");
});

test.after(() => { if (server) server.close(); });

test("BV-1: la cadena completa corre en codigo y el video queda anotado en el clip", async () => {
  const r = await ejecutarVideoBuzzy(raiz, { indice: 0, movimiento: "The boy walks toward the camera, smiling" }, { intervaloMs: 25, maxEsperaMs: 8000 });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
  assert.equal(r.taskId, "gt_mini_ok");
  assert.equal(r.modelo, "dreamina-seedance-2-0-mini-260615");
  assert.equal(r.creditosConsumidos, 112);
  assert.match(r.video, /^public\/assets\/video-clip-t01-01-\d+-[0-9a-f]+\.mp4$/);
  const absVideo = path.join(raiz, r.video);
  assert.ok(fs.existsSync(absVideo), "el MP4 bajo al proyecto");
  assert.deepEqual(fs.readFileSync(absVideo), VIDEO_BYTES);
  const estado = estudio.leerEstado(raiz);
  assert.equal(estado.storyboard.clips[0].video, r.video);
  const bitacora = JSON.parse(fs.readFileSync(path.join(raiz, ".editcore", "buzzy-ultimo.json"), "utf8"));
  const pasos = bitacora.pasos.map((p) => p.paso);
  assert.deepEqual(pasos, ["fotograma", "compuerta", "upload_file", "put", "confirm_file_upload", "list_model", "generate_video", "get_task", "reintento", "generate_video", "get_task", "get_task", "descarga", "anotado"]);
  const reintento = bitacora.pasos.find((p) => p.paso === "reintento");
  assert.equal(reintento.modeloRechazado, "dreamina-seedance-2-0-fast-260128");
  assert.match(reintento.motivo, /not available on the user's current plan/);
  assert.equal(bitacora.error, undefined);
});

test("BV-2: el servidor recibio el protocolo exacto, en orden y con los valores del catalogo", () => {
  const tools = llamadas.filter((l) => l.method === "tools/call").map((l) => l.tool);
  assert.deepEqual(tools, ["upload_file", "confirm_file_upload", "list_model", "generate_video", "get_task", "generate_video", "get_task", "get_task"]);
  const up = llamadas.find((l) => l.tool === "upload_file");
  assert.equal(up.args.filename, "foto.png");
  assert.equal(up.args.content_length, FOTO_BYTES.length);
  assert.equal(putBytes, FOTO_BYTES.length, "el PUT llevo los bytes exactos del fotograma");
  assert.equal(putHeaders.contentType, "image/png", "el PUT lleva el Content-Type que la firma cubre");
  assert.equal(putHeaders.ifNoneMatch, "*", "el PUT lleva el If-None-Match que la firma cubre");
  const confirm = llamadas.find((l) => l.tool === "confirm_file_upload");
  assert.match(confirm.args.url, /file-service\/foto\.png$/);
  const gens = llamadas.filter((l) => l.tool === "generate_video");
  assert.equal(gens.length, 2);
  assert.equal(gens[0].args.model, "dreamina-seedance-2-0-fast-260128");
  assert.equal(gens[1].args.model, "dreamina-seedance-2-0-mini-260615");
  const gen = gens[0];
  assert.equal(gen.args.resolution, "720p");
  assert.equal(gen.args.aspect_ratio, "9:16");
  assert.equal(gen.args.duration, 10, "escena principal: la MAYOR duracion del modelo (regla de Luis), no la del clip");
  assert.deepEqual(gen.args.image_urls, [`http://127.0.0.1:${port}/file-service/foto.png`]);
  assert.match(gen.args.prompt, /walks toward the camera/);
});

test("BV-3: sin fotograma en el disco se niega SIN llamar a Buzzy (cero gasto)", async () => {
  const raiz2 = fs.mkdtempSync(path.join(os.tmpdir(), "video-buzzy-sin-"));
  const estado = estudio.leerEstado(raiz2);
  estado.storyboard = { aprobado: true, clips: [{ id: "T01-C01", duracion: 5, fotograma: "public/assets/no-existe.png", video: "" }] };
  estudio.guardarEstado(raiz2, estado);
  fs.mkdirSync(path.join(raiz2, ".editcore"), { recursive: true });
  fs.copyFileSync(path.join(raiz, ".editcore", "mcp.json"), path.join(raiz2, ".editcore", "mcp.json"));
  const antes = llamadas.length;
  const r = await ejecutarVideoBuzzy(raiz2, { indice: 0 }, { intervaloMs: 25, maxEsperaMs: 1000 });
  assert.equal(r.ok, false);
  assert.match(r.error, /no esta en el disco/);
  assert.equal(llamadas.length, antes, "ninguna llamada salio hacia Buzzy");
});

test("BV-5: si la subida falla, la bitacora guarda el error verbatim y no se genera nada", async () => {
  const raiz3 = fs.mkdtempSync(path.join(os.tmpdir(), "video-buzzy-falla-"));
  fs.mkdirSync(path.join(raiz3, "public", "assets"), { recursive: true });
  fs.writeFileSync(path.join(raiz3, "public", "assets", "falla.png"), FOTO_BYTES);
  const estado = estudio.leerEstado(raiz3);
  estado.ajustes = { ...estado.ajustes, formato: "9:16", calidad: "720p", duracion: 5, modoAutorizacion: "auto" };
  estado.storyboard = { aprobado: true, clips: [{ id: "T01-C01", duracion: 5, fotograma: "public/assets/falla.png", video: "" }] };
  estudio.guardarEstado(raiz3, estado);
  fs.mkdirSync(path.join(raiz3, ".editcore"), { recursive: true });
  fs.copyFileSync(path.join(raiz, ".editcore", "mcp.json"), path.join(raiz3, ".editcore", "mcp.json"));
  const generacionesAntes = llamadas.filter((l) => l.tool === "generate_video").length;
  const r = await ejecutarVideoBuzzy(raiz3, { indice: 0 }, { intervaloMs: 25, maxEsperaMs: 1000 });
  assert.equal(r.ok, false);
  assert.match(r.error, /HTTP 500/);
  assert.equal(r.bitacora, ".editcore/buzzy-ultimo.json");
  const bitacora = JSON.parse(fs.readFileSync(path.join(raiz3, ".editcore", "buzzy-ultimo.json"), "utf8"));
  assert.match(bitacora.error, /HTTP 500/);
  assert.deepEqual(bitacora.pasos.map((p) => p.paso), ["fotograma", "compuerta", "upload_file"]);
  assert.equal(llamadas.filter((l) => l.tool === "generate_video").length, generacionesAntes, "no se creo ninguna tarea de video");
});

test("BV-6: el orden de candidatos pone primero el fast probado y cae al contrato verificado si el catalogo no se interpreta", () => {
  const entrada = (id) => ({ id, output_modalities: ["video"], resolutions: ["720p"], aspect_ratios: ["9:16"], durations: [5, 10] });
  const lista = { models: [entrada("dreamina-seedance-2-0-260128"), entrada("dreamina-seedance-2-0-mini-260615"), entrada("dreamina-seedance-2-0-fast-260128")] };
  const c = candidatosModelosBuzzy(lista, { formato: "9:16", calidad: "720p", duracionDeseada: 10 });
  assert.deepEqual(c.map((x) => x.id), ["dreamina-seedance-2-0-fast-260128", "dreamina-seedance-2-0-mini-260615", "dreamina-seedance-2-0-260128"]);
  assert.equal(c[0].duracion, 10);
  const sinCatalogo = candidatosModelosBuzzy({ _texto: "basura" }, { formato: "9:16", calidad: "720p", duracionDeseada: 5 });
  assert.deepEqual(sinCatalogo.map((x) => x.id), ["dreamina-seedance-2-0-fast-260128"]);
  // Regla de duracion de Luis: maxima = la mayor del modelo;
  // corta = la menor util (tomas de apoyo).
  const maxima = candidatosModelosBuzzy(lista, { formato: "9:16", calidad: "720p", modo: "maxima" });
  assert.equal(maxima[0].duracion, 10);
  const corta = candidatosModelosBuzzy(lista, { formato: "9:16", calidad: "720p", modo: "corta" });
  assert.equal(corta[0].duracion, 5);
});

test("BV-7: una toma de apoyo se genera corta (alcance apoyo)", async () => {
  const antes = llamadas.filter((l) => l.tool === "generate_video").length;
  const r = await ejecutarVideoBuzzy(raiz, { indice: 0, alcance: "apoyo" }, { intervaloMs: 25, maxEsperaMs: 8000 });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(r.duracion, 5);
  const gens = llamadas.filter((l) => l.tool === "generate_video").slice(antes);
  assert.ok(gens.length >= 1 && gens.every((g) => g.args.duration === 5), "todas las generaciones de apoyo van a 5 s");
});

test("BV-8: la muestra de dialogo usa SOLO el modelo declarado (Seedance 2.5), y un modelo inexistente se declara sin gastar", async () => {
  const antes = llamadas.filter((l) => l.tool === "generate_video").length;
  const r = await ejecutarVideoBuzzy(raiz, { indice: 0, modelo: "Seedance 2.5", movimiento: "The boy says in Spanish: \"No tengas miedo\"" }, { intervaloMs: 25, maxEsperaMs: 8000 });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(r.modelo, "Seedance 2.5");
  const gens = llamadas.filter((l) => l.tool === "generate_video").slice(antes);
  assert.equal(gens.length, 1, "la muestra genera una sola vez, sin caer a otra familia");
  assert.equal(gens[0].args.model, "Seedance 2.5");
  assert.match(gens[0].args.prompt, /No tengas miedo/);

  const antes2 = llamadas.filter((l) => l.tool === "generate_video").length;
  const r2 = await ejecutarVideoBuzzy(raiz, { indice: 0, modelo: "Modelo Que No Existe" }, { intervaloMs: 25, maxEsperaMs: 8000 });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /no trae ningun modelo/);
  assert.equal(llamadas.filter((l) => l.tool === "generate_video").length, antes2, "sin coincidencia no se genera nada");
});

test("BV-4: la herramienta esta cableada al chat (definicion, clasificacion, compuerta Nexus)", () => {
  const toolsSrc = fs.readFileSync(path.join(__dirname, "..", "runtime", "tools", "tools.js"), "utf8");
  const classifySrc = fs.readFileSync(path.join(__dirname, "..", "runtime", "tools", "classify.js"), "utf8");
  const adaptadorSrc = fs.readFileSync(path.join(__dirname, "..", "runtime", "tools", "nuevo", "adaptador.js"), "utf8");
  assert.match(toolsSrc, /"estudio_generar_video_buzzy"/);
  assert.match(classifySrc, /"estudio_generar_video_buzzy"/);
  assert.match(adaptadorSrc, /"estudio_generar_video_buzzy"/);
  const { getToolDefinitions } = require("../runtime/tools/tools");
  const defs = getToolDefinitions({ allowWrite: true, isFullAccess: true });
  assert.ok(defs.some((d) => d.function?.name === "estudio_generar_video_buzzy"), "la definicion llega al chat");
});

test("BV-8: fuente referencias — el contrato real de Buzzy, sin fotograma compuesto", async () => {
  const raizRef = fs.mkdtempSync(path.join(os.tmpdir(), "video-buzzy-ref-"));
  fs.mkdirSync(path.join(raizRef, "public", "assets"), { recursive: true });
  fs.writeFileSync(path.join(raizRef, "public", "assets", "retrato-javier.png"), FOTO_BYTES);
  fs.writeFileSync(path.join(raizRef, "public", "assets", "placa-calle.jpg"), FOTO_BYTES);
  // [FORMA EXACTA DE PRODUCCION] El plan NO se escribe a
  // mano: lo construye construirPlanClip desde la biblia,
  // las locaciones y el guion oficial, como en la app.
  // La primera version de esta bateria tecleo el plan con
  // el campo «archivo» y paso en verde mientras la app
  // real se negaba: el plan real guarda la ruta en
  // «referencia».
  fs.writeFileSync(path.join(raizRef, "guion-oficial.md"), "Toma 1\nJavier pregunta si puede jugar.\n\nJAVIER: Puedo jugar contigo?\n", "utf8");
  const est = estudio.leerEstado(raizRef);
  est.guion = { archivo: "guion-oficial.md" };
  est.ajustes = { ...est.ajustes, formato: "16:9", calidad: "720p", duracion: 10, modoAutorizacion: "auto" };
  est.biblia = [{ nombre: "Javier", descripcion: "Nino de 10 anos.", bloque: "10-year-old boy", retrato: "public/assets/retrato-javier.png" }];
  est.locaciones = [{ nombre: "Calle casa Javier", descripcion: "La calle.", bloque: "quiet street", referencia: "public/assets/placa-calle.jpg" }];
  est.storyboard = {
    aprobado: true,
    clips: [{ id: "T01-C04", toma: 1, descripcion: "Javier pregunta a Naomi si puede jugar, en Calle casa Javier", prompt: "Javier in Calle casa Javier", duracion: 10, fotograma: "", video: "" }],
  };
  estudio.guardarEstado(raizRef, est);
  const plan = estudio.construirPlanClip(raizRef, estudio.leerEstado(raizRef), 0);
  assert.equal(plan.referencias.personajes.length, 1, "el plan real no derivo al personaje");
  assert.equal(plan.referencias.personajes[0].referencia, "public/assets/retrato-javier.png", "el plan real no trae la ruta en «referencia»");
  est.storyboard.clips[0].plan = plan;
  estudio.guardarEstado(raizRef, est);
  fs.mkdirSync(path.join(raizRef, ".editcore"), { recursive: true });
  fs.writeFileSync(path.join(raizRef, ".editcore", "mcp.json"), JSON.stringify({
    enabled: true,
    servers: [{ id: "buzzy", name: "Buzzy", transport: "http", url: `http://127.0.0.1:${port}/mcp`, headers: {}, allowedTools: [] }],
  }), "utf8");
  const marca = llamadas.length;
  const r = await ejecutarVideoBuzzy(raizRef, { indice: 0, fuente: "referencias", modelo: "Seedance 2.5" }, { intervaloMs: 25, maxEsperaMs: 8000 });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
  const gen = llamadas.slice(marca).find((l) => l.tool === "generate_video");
  assert.ok(gen, "no hubo generate_video");
  assert.equal(gen.args.image_urls.length, 2, `image_urls debio traer retrato + placa: ${JSON.stringify(gen.args.image_urls)}`);
  assert.ok(gen.args.image_urls[0].includes("retrato-javier"), "la primera referencia es el retrato");
  assert.ok(gen.args.image_urls[1].includes("placa-calle"), "la segunda referencia es la placa");
  assert.equal(gen.args.video_urls, undefined, "sin clip anterior no va video_urls");
  assert.ok(gen.args.prompt.includes("<<<image_1>>> es Javier"), `el prompt no identifica la imagen 1: ${gen.args.prompt.slice(0, 200)}`);
  assert.ok(gen.args.prompt.includes("<<<image_2>>> es la locacion"), "el prompt no identifica la locacion");
  assert.ok(gen.args.prompt.includes("Puedo jugar contigo?"), "el dialogo verbatim del plan no llego al prompt");
  assert.ok(gen.args.prompt.includes("No background music"), "sin la clausula de sonido de Buzzy");
  const bitacora = JSON.parse(fs.readFileSync(path.join(raizRef, ".editcore", "buzzy-ultimo.json"), "utf8"));
  assert.equal(bitacora.pasos[0].paso, "referencias", "la bitacora abre con el paso de referencias");
  const descarga = bitacora.pasos.find((p) => p.paso === "descarga");
  assert.ok(descarga.urlDescarga && descarga.urlDescarga.includes("file.mp4"), "la bitacora no guardo la URL de descarga");
});
