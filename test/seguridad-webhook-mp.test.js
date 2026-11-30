"use strict";

// [CORRECCIÓN SEGURIDAD 1 — 2026-11-29] El webhook de Mercado Pago no
// puede fallar abierto: verifySignature devolvía true cuando el secreto
// no estaba configurado, así que la firma no autenticaba nada. Esta
// batería ejerce la función real de supabase/functions/payments/mp.mjs.

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const loadMp = () => import(pathToFileURL(path.join(ROOT, "supabase/functions/payments/mp.mjs")).href);

const SECRET = "secreto-de-prueba";
const firmaValida = (dataId) => {
  const manifest = `id:${dataId};request-id:req-1;ts:1704908010;`;
  const v1 = crypto.createHmac("sha256", SECRET).update(manifest).digest("hex");
  return `ts=1704908010,v1=${v1}`;
};

test("S-1: sin secreto configurado, ninguna firma vale (falla cerrado)", async () => {
  const { verifySignature } = await loadMp();
  assert.equal(await verifySignature({ secret: "", signature: firmaValida("123"), requestId: "req-1", dataId: "123" }), false);
  assert.equal(await verifySignature({ secret: "", signature: "", requestId: "", dataId: "123" }), false);
});

test("S-2: secreto ausente (undefined) tambien falla cerrado", async () => {
  const { verifySignature } = await loadMp();
  assert.equal(await verifySignature({ secret: undefined, signature: firmaValida("123"), requestId: "req-1", dataId: "123" }), false);
});

test("S-3: con secreto, la firma valida sigue pasando", async () => {
  const { verifySignature } = await loadMp();
  assert.equal(await verifySignature({ secret: SECRET, signature: firmaValida("123"), requestId: "req-1", dataId: "123" }), true);
});

test("S-4: con secreto, la firma de otro pago se rechaza", async () => {
  const { verifySignature } = await loadMp();
  assert.equal(await verifySignature({ secret: SECRET, signature: firmaValida("123"), requestId: "req-1", dataId: "124" }), false);
});

test("S-5: con secreto, firma vacia o malformada se rechaza", async () => {
  const { verifySignature } = await loadMp();
  assert.equal(await verifySignature({ secret: SECRET, signature: "", requestId: "", dataId: "123" }), false);
  assert.equal(await verifySignature({ secret: SECRET, signature: "basura", requestId: "req-1", dataId: "123" }), false);
});
