"use strict";

// ============================================================
// BATERIA v5.4.7 — CONFIG DE CUENTAS EN EL PAQUETE
// Defecto de origen (prueba del extraño, 2026-12-14): la app de
// la Store no podia iniciar sesion ("El servidor de cuentas no
// esta configurado en esta instalacion") porque el .appx salio
// SIN runtime/editcore-cloud.generated.json: ningun constructor
// corria la generacion ni el gate la verificaba.
// Esta bateria prueba:
// (a) la generacion produce un JSON valido desde un .env.local
//     fixture (claves FALSAS de prueba, ninguna real);
// (b) la compuerta RECHAZA sin archivo, con service_role y sin
//     URL https;
// (c) la compuerta ACEPTA con un fixture valido, validado con
//     loadCloudConfig en semantica empaquetada (sin entorno);
// (d) ambos constructores (build-store y build-windows) corren
//     generacion + compuerta ANTES de electron-builder.
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const appRoot = path.join(__dirname, "..");
const { generarConfigCuentas, verificarConfigCuentas } = require("../scripts/write-cloud-config");
const { loadCloudConfig } = require("../runtime/editcore-cloud-config");

const URL_FIXTURE = "https://fixture-cuentas.example.supabase.co";
const jwtFalso = (rol) => [
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
  Buffer.from(JSON.stringify({ role: rol, ref: "fixture" })).toString("base64url"),
  "firma-falsa",
].join(".");
const ANON_FALSA = jwtFalso("anon");
const SERVICE_FALSA = jwtFalso("service_role");

function fixtureRepo(envLocal) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ec-cloud-fixture-"));
  const repo = path.join(dir, "repo");
  const destino = path.join(dir, "app");
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(path.join(destino, "runtime"), { recursive: true });
  if (envLocal !== null) fs.writeFileSync(path.join(repo, ".env.local"), envLocal, "utf8");
  return { repo, destino };
}

const ENV_VALIDO = `EDITCOREAI_CLOUD_PUBLIC_URL=${URL_FIXTURE}\nEDITCOREAI_CLOUD_ANON_KEY=${ANON_FALSA}\n`;

test("C1: la generacion produce un JSON valido desde un .env.local fixture", () => {
  const { repo, destino } = fixtureRepo(ENV_VALIDO);
  const out = generarConfigCuentas({ repoRoot: repo, targetRoot: destino, env: {} });
  assert.equal(out, path.join(destino, "runtime", "editcore-cloud.generated.json"));
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(data.url, URL_FIXTURE);
  assert.equal(data.anonKey, ANON_FALSA);
  const cfg = loadCloudConfig({ packaged: true, generatedFile: out, envFile: null, env: {} });
  assert.equal(cfg.configured, true, "con el archivo generado, la app empaquetada debe quedar configurada");
});

test("C2: la compuerta rechaza cuando falta el archivo generado", () => {
  const inexistente = path.join(os.tmpdir(), "ec-cloud-fixture-no-existe", "editcore-cloud.generated.json");
  const problemas = verificarConfigCuentas({ generatedFile: inexistente });
  assert.ok(problemas.length >= 1, "sin archivo generado la compuerta debe fallar");
});

test("C3: la compuerta y la generacion rechazan una clave service_role", () => {
  const { repo, destino } = fixtureRepo(`EDITCOREAI_CLOUD_PUBLIC_URL=${URL_FIXTURE}\nEDITCOREAI_CLOUD_ANON_KEY=${SERVICE_FALSA}\n`);
  assert.throws(
    () => generarConfigCuentas({ repoRoot: repo, targetRoot: destino, env: {} }),
    /service_role/,
    "generar con service_role debe detenerse",
  );
  const generado = path.join(destino, "runtime", "editcore-cloud.generated.json");
  fs.writeFileSync(generado, JSON.stringify({ url: URL_FIXTURE, anonKey: SERVICE_FALSA }) + "\n", "utf8");
  const problemas = verificarConfigCuentas({ generatedFile: generado });
  assert.ok(problemas.length >= 1, "un archivo generado con service_role debe ser rechazado");
  const cfg = loadCloudConfig({ packaged: true, generatedFile: generado, envFile: null, env: {} });
  assert.equal(cfg.configured, false);
});

test("C4: la compuerta y la generacion rechazan cuando falta la URL https", () => {
  const sinUrl = fixtureRepo(`EDITCOREAI_CLOUD_ANON_KEY=${ANON_FALSA}\n`);
  assert.throws(
    () => generarConfigCuentas({ repoRoot: sinUrl.repo, targetRoot: sinUrl.destino, env: {} }),
    /EDITCOREAI_CLOUD_PUBLIC_URL/,
    "generar sin URL debe detenerse",
  );
  const generado = path.join(sinUrl.destino, "runtime", "editcore-cloud.generated.json");
  fs.writeFileSync(generado, JSON.stringify({ anonKey: ANON_FALSA }) + "\n", "utf8");
  const problemas = verificarConfigCuentas({ generatedFile: generado });
  assert.ok(problemas.length >= 1, "un archivo generado sin URL debe ser rechazado");
});

test("C5: la compuerta acepta un fixture valido (revalida aunque el archivo ya exista)", () => {
  const { repo, destino } = fixtureRepo(ENV_VALIDO);
  generarConfigCuentas({ repoRoot: repo, targetRoot: destino, env: {} });
  const generado = path.join(destino, "runtime", "editcore-cloud.generated.json");
  assert.deepEqual(verificarConfigCuentas({ generatedFile: generado }), []);
  assert.deepEqual(verificarConfigCuentas({ targetRoot: destino }), []);
});

test("C6: ambos constructores generan y verifican ANTES de electron-builder", () => {
  for (const nombre of ["build-store.js", "build-windows.js"]) {
    const fuente = fs.readFileSync(path.join(appRoot, "scripts", nombre), "utf8");
    const iGenerar = fuente.indexOf("generarConfigCuentas");
    const iVerificar = fuente.indexOf("verificarConfigCuentas");
    const iBuilder = fuente.indexOf("electron-builder/out/cli/cli.js");
    assert.ok(iGenerar >= 0, `${nombre}: falta el paso de generacion de la config de cuentas`);
    assert.ok(iVerificar >= 0, `${nombre}: falta la compuerta de la config de cuentas`);
    assert.ok(iBuilder >= 0, `${nombre}: no se encontro la invocacion de electron-builder`);
    assert.ok(iGenerar < iBuilder, `${nombre}: la generacion debe ir ANTES de electron-builder`);
    assert.ok(iVerificar < iBuilder, `${nombre}: la compuerta debe ir ANTES de electron-builder`);
  }
  const generador = fs.readFileSync(path.join(appRoot, "scripts", "write-cloud-config.js"), "utf8");
  assert.match(generador, /require\.main === module/, "write-cloud-config debe conservar su CLI (main solo al ejecutarse directo)");
  const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, "package.json"), "utf8"));
  assert.equal(pkg.scripts["cuentas:config-exe"], "node scripts/write-cloud-config.js");
});
