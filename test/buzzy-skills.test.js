// Bateria de las SKILLS DE BUZZY instaladas en EditCoreAI
// (2026-12-04, a pedido de Luis): las 55 del catalogo que
// Luis paso viven en brain-seed/skills/buzzy-* y el motor
// REAL de skills las lista y las casa con pedidos reales.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const eng = require("../runtime/skills-engine.js");
const ESPERADAS = 55;

test("BS-1: las 55 skills de Buzzy estan instaladas y el motor las lista", () => {
  const dirs = fs.readdirSync(path.join(raiz, "brain-seed", "skills")).filter((d) => d.startsWith("buzzy-"));
  assert.equal(dirs.length, ESPERADAS);
  const all = eng.listAllSkills({ projectRoot: "", userDataPath: "" });
  const bz = all.filter((s) => String(s.name || "").startsWith("buzzy-"));
  assert.equal(bz.length, ESPERADAS);
  for (const s of bz) assert.ok(s.description && s.description.length > 40, `${s.name} sin descripcion util`);
});

test("BS-2: cada skill trae disparadores y la clausula de honestidad", () => {
  const dirs = fs.readdirSync(path.join(raiz, "brain-seed", "skills")).filter((d) => d.startsWith("buzzy-"));
  for (const d of dirs) {
    const t = fs.readFileSync(path.join(raiz, "brain-seed", "skills", d, "SKILL.md"), "utf8");
    assert.ok(t.startsWith("---"), `${d} sin frontmatter`);
    assert.ok(t.includes("triggers:"), `${d} sin triggers`);
    assert.ok(t.includes("Honestidad obligatoria"), `${d} sin clausula de honestidad`);
    assert.ok(t.includes("Disciplina de ejecucion"), `${d} sin disciplina de ejecucion`);
  }
});

test("BS-3: el motor casa pedidos reales con la skill correcta", () => {
  const all = eng.listAllSkills({ projectRoot: "", userDataPath: "" });
  const casos = [
    ["quiero un anuncio ugc para tiktok de mi producto", "buzzy-ugc-ads"],
    ["hazme una pelicula con esta historia, ai film", "buzzy-ai-film"],
    ["necesito las imagenes de mi ficha de amazon", "buzzy-amazon-listing-images"],
    ["un video musical para esta cancion", "buzzy-music-videos"],
    ["traduce este video a ingles", "buzzy-video-translate"],
    ["una serie corta vertical de drama", "buzzy-drama-series"],
    ["analiza a mi competencia y hazme un anuncio", "buzzy-competitor-research"],
    ["hazme un poster para mi campana", "buzzy-poster"],
  ];
  for (const [pedido, esperada] of casos) {
    const m = eng.matchSkillsForPrompt(pedido, all).map((s) => s.name);
    assert.ok(m.includes(esperada), `"${pedido}" debio casar ${esperada} y caso ${JSON.stringify(m)}`);
  }
});
