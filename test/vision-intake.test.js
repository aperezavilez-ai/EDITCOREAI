"use strict";

const assert = require("node:assert/strict");
const {
  normalizeImages,
  buildOpenAiImageContent,
  convertContentPartForAnthropic,
  convertContentPartForGemini,
  modelSupportsVision,
  ensureVisionRoute,
} = require("../runtime/vision-intake");
const {
  shouldPersistTool,
  summarizeToolResult,
} = require("../runtime/external-knowledge-persist");

const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

{
  const images = normalizeImages([{ name: "a.png", dataUrl: tinyPng }]);
  assert.equal(images.length, 1);
  assert.equal(images[0].mimeType, "image/png");
}

{
  const content = buildOpenAiImageContent("mira esto", [{ dataUrl: tinyPng }]);
  assert.ok(Array.isArray(content));
  assert.equal(content[0].type, "text");
  assert.equal(content[1].type, "image_url");
}

{
  const part = convertContentPartForAnthropic({ type: "image_url", image_url: { url: tinyPng } });
  assert.equal(part.type, "image");
  assert.equal(part.source.type, "base64");
  assert.equal(part.source.media_type, "image/png");
}

{
  const part = convertContentPartForGemini({ type: "image_url", image_url: { url: tinyPng } });
  assert.ok(part.inlineData);
  assert.equal(part.inlineData.mimeType, "image/png");
}

assert.equal(modelSupportsVision("gpt-4o"), true);
assert.equal(modelSupportsVision("claude-sonnet-4-6"), true);
assert.equal(modelSupportsVision("editcore-nexus-v5"), false);
assert.equal(modelSupportsVision("text-only-7b"), false);

{
  const imagesFromStrings = normalizeImages([tinyPng]);
  assert.equal(imagesFromStrings.length, 1);
  assert.equal(imagesFromStrings[0].mimeType, "image/png");
}

{
  // [REESCRITA — CIERRE DE RESURRECCIÓN, FASE 4] Antes este
  // caso no pasaba candidatos y esperaba la ruta a glm-5.2 con
  // la llave DEL ENTORNO (por eso solo pasaba en la máquina de
  // Luis, que tiene .env.local): el candidato fabricado se
  // asignaba directo, saltándose hasta el puntaje de visión.
  // Ahora el candidato es explícito y pasa por el puntaje,
  // como lo pasan los llamadores reales desde los perfiles
  // guardados en la bóveda.
  const routedNexus = ensureVisionRoute({
    model: "editcore-nexus-v5",
    images: [{ dataUrl: tinyPng }],
    candidates: [
      { model: "claude-sonnet-4.6", apiKey: "sk-explicita", baseUrl: "https://api.meai.cloud/v1", providerKey: "meai" },
    ],
  });
  assert.equal(routedNexus.routed, true);
  assert.equal(routedNexus.model, "claude-sonnet-4.6");
  assert.equal(routedNexus.apiKey, "sk-explicita");
}

{
  // Sin candidato explícito NO hay ruta, aunque el entorno
  // traiga una llave: nada se fabrica desde process.env.
  const previas = { a: process.env.EDITCOREAI_MEAI_API_KEY, b: process.env.MEAI_API_KEY };
  process.env.EDITCOREAI_MEAI_API_KEY = "sk-del-entorno";
  process.env.MEAI_API_KEY = "sk-del-entorno";
  try {
    const sinRuta = ensureVisionRoute({
      model: "editcore-nexus-v5",
      images: [{ dataUrl: tinyPng }],
    });
    assert.equal(sinRuta.routed, false);
    assert.equal(sinRuta.reason, "no-vision-candidate");
  } finally {
    if (previas.a === undefined) delete process.env.EDITCOREAI_MEAI_API_KEY; else process.env.EDITCOREAI_MEAI_API_KEY = previas.a;
    if (previas.b === undefined) delete process.env.MEAI_API_KEY; else process.env.MEAI_API_KEY = previas.b;
  }
}

{
  const routed = ensureVisionRoute({
    model: "text-only-7b",
    images: [{ dataUrl: tinyPng }],
    candidates: [
      { model: "gemini-2.5-flash", apiKey: "k", baseUrl: "https://example.com", providerKey: "gemini" },
    ],
  });
  assert.equal(routed.routed, true);
  assert.equal(routed.model, "gemini-2.5-flash");
}

assert.equal(shouldPersistTool("fetch_url", "x".repeat(100)), true);
assert.equal(shouldPersistTool("read_file", "x".repeat(100)), false);
assert.ok(summarizeToolResult("fetch_url", { ok: true, body: "docs" }).includes("docs"));

console.log("vision-intake + external-knowledge-persist ok");
