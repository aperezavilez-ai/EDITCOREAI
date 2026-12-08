"use strict";

// [BATERIA DE LA SKILL DEL DIRECTOR, 2026-12-02] La skill
// de CineditCore debe ser visible por las DOS rutas de
// produccion: el matcher de skills del turno de chat
// (skills-engine.listAllSkills + matchSkillsForPrompt,
// lo que main.js corre en cada turno) y el lector de
// cuerpos read_skill del Cerebro (listSkills con los
// sharedSkillPaths que main.js le pasa). La primera
// version vivia en skills/ del repo, una carpeta que
// NINGUNA de las dos rutas escanea: el director quedo
// invisible y el agente respondio como programador
// generico (juicio en vivo de Luis, 2026-12-02). Su casa
// es brain-seed/skills, la raiz compartida de ambas.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EditCoreBrainService } = require("../brain-service");
const skillsEngine = require("../runtime/skills-engine");

const SKILL_FILE = path.join(__dirname, "..", "brain-seed", "skills", "cineditcore-director", "SKILL.md");
const FRASE_DE_LUIS = "Prepara todo el guion; haremos solo la escena 1";

test("SD-1: las rutas de produccion ven la skill y la frase real la activa", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ec-sd-"));
  // Ruta 1: el matcher del turno de chat (main.js).
  const todas = skillsEngine.listAllSkills({ projectRoot: tmp, userDataPath: tmp });
  const director = todas.find((s) => s.name === "cineditcore-director");
  assert.ok(director, "listAllSkills (la ruta del turno) no ve la skill del director");
  assert.ok(director.description.length > 40);
  const activadas = skillsEngine.matchSkillsForPrompt(FRASE_DE_LUIS, todas);
  assert.ok(
    activadas.some((s) => s.name === "cineditcore-director"),
    `la frase de Luis no activa la skill del director (activadas: ${activadas.map((s) => s.name).join(", ") || "ninguna"})`,
  );
  // Ruta 2: read_skill del Cerebro con los sharedSkillPaths
  // que main.js pasa en produccion (brain-seed/skills primero).
  const svc = Object.create(EditCoreBrainService.prototype);
  svc.sharedSkillPaths = [path.join(__dirname, "..", "brain-seed", "skills")];
  svc.userDataPath = tmp;
  const leida = await svc.readSkillForAgent("", "cineditcore-director");
  assert.ok(leida.content.includes("Planear es gratis"), "read_skill no cargo el cuerpo completo del director");
});

test("SD-2: la skill nombra las herramientas reales del puente y de generacion", () => {
  const texto = fs.readFileSync(SKILL_FILE, "utf8");
  for (const herramienta of [
    "estudio_estado",
    "estudio_contenido",
    "estudio_leer_guion",
    "estudio_cargar_guion",
    "estudio_guardar_biblia",
    "estudio_guardar_ajustes",
    "estudio_registrar_foto",
    "estudio_guardar_storyboard",
    "estudio_aprobar_storyboard",
    "estudio_anotar",
    "estudio_montar",
    "generate_image",
    "generate_video",
    "referenciasRutas",
    "imagenRuta",
  ]) {
    assert.ok(texto.includes(herramienta), `la skill no nombra ${herramienta}`);
  }
});

test("SD-3: la skill carga las reglas de dinero, continuidad y modo total", () => {
  const texto = fs.readFileSync(SKILL_FILE, "utf8");
  assert.match(texto, /Planear es gratis/i);
  assert.match(texto, /Ningun lote sin muestra/i);
  assert.match(texto, /decisiones de continuidad/i);
  assert.match(texto, /IMPLICACION/);
  assert.match(texto, /crealo todo/i);
  assert.match(texto, /permanece sin cambios/i);
  // La preparacion es global; la produccion, por alcance.
  assert.match(texto, /Preparación global, producción por alcance/);
  assert.match(texto, /haremos solo el capítulo 1/);
});

test("SD-4: el catalogo completo de producciones y su entrada guiada", () => {
  const texto = fs.readFileSync(SKILL_FILE, "utf8");
  // La orden de Luis (2026-12-02): TODO el conocimiento de
  // producciones y la entrada por catalogo — el usuario
  // dice "vamos a crear un proyecto", el agente ofrece la
  // lista, el usuario escoge y el agente guia paso a paso
  // pidiendo solo lo que ese tipo necesita.
  assert.match(texto, /El catalogo de producciones/);
  assert.match(texto, /vamos a crear un\s+proyecto/);
  for (const tipo of [
    "Pelicula",
    "Serie corta",
    "Cortometraje",
    "Comercial publicitario",
    "Video musical",
    "Historia animada",
    "Logotipo con movimiento",
    "Video desde una foto",
    "Contenido para redes",
  ]) {
    assert.ok(texto.includes(tipo), `el catalogo no ofrece ${tipo}`);
  }
  assert.match(texto, /Flujos por tipo de produccion/);
  assert.match(texto, /la cancion manda/i);
  assert.match(texto, /biblia es COMPARTIDA/);
  assert.match(texto, /un complemento/);
});

test("SD-5: la skill trae el motor de cine Seedance y la compuerta de composicion", () => {
  // La orden de Luis (2026-12-02): Seedance via ME AI es el motor
  // de calidad cinematografica (modelo sd-2-c2, token propio en
  // video-meai.json) y la composicion es obligatoria: el video
  // nace del fotograma compuesto, nunca del retrato.
  const texto = fs.readFileSync(SKILL_FILE, "utf8");
  assert.match(texto, /sd-2-c2/);
  assert.match(texto, /video-meai\.json/);
  assert.match(texto, /Seedance via ME AI/);
  assert.match(texto, /compuerta de composicion/i);
  assert.match(texto, /nunca le pidas el token en el chat/i);
});
