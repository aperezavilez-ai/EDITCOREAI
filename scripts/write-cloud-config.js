#!/usr/bin/env node
"use strict";

// Genera runtime/editcore-cloud.generated.json (ignorado por git) para el EXE empaquetado
// con la dirección pública del servidor de cuentas y su clave anon, tomadas de .env.local.
// Uso: node scripts/write-cloud-config.js [carpeta_destino_de_la_app]
//
// Los constructores (scripts/build-store.js y scripts/build-windows.js) importan
// generarConfigCuentas + verificarConfigCuentas de este módulo y los corren ANTES
// de electron-builder: sin el archivo generado, la app empaquetada no conoce la
// clave anon y el inicio de sesión queda deshabilitado ("servidor de cuentas no
// configurado"). La compuerta revalida el archivo con la semántica de la app
// empaquetada (sin variables de entorno ni .env.local) y detiene la construcción
// si la config no queda configurada.

const fs = require("node:fs");
const path = require("node:path");
const { parseEnvFile, looksLikeServiceRole, loadCloudConfig } = require("../runtime/editcore-cloud-config");

function generarConfigCuentas(options = {}) {
  const repoRoot = options.repoRoot || path.join(__dirname, "..");
  const targetRoot = path.resolve(options.targetRoot || repoRoot);
  const env = { ...parseEnvFile(path.join(repoRoot, ".env.local")), ...(options.env || process.env) };
  const url = String(env.EDITCOREAI_CLOUD_PUBLIC_URL || "").replace(/\/+$/, "");
  const anonKey = String(env.EDITCOREAI_CLOUD_ANON_KEY || "").trim();
  if (!/^https:\/\//.test(url)) throw new Error("Falta EDITCOREAI_CLOUD_PUBLIC_URL (https) en .env.local");
  if (!anonKey) throw new Error("Falta EDITCOREAI_CLOUD_ANON_KEY en .env.local");
  if (looksLikeServiceRole(anonKey)) throw new Error("EDITCOREAI_CLOUD_ANON_KEY es una service_role: no se empaqueta");
  const out = path.join(targetRoot, "runtime", "editcore-cloud.generated.json");
  fs.writeFileSync(out, JSON.stringify({ url, anonKey }, null, 2) + "\n", "utf8");
  return out;
}

// Compuerta dura de empaquetado: el archivo generado debe dejar la config de
// cuentas CONFIGURADA bajo la semántica de la app empaquetada (packaged: true,
// sin entorno y sin .env.local). Devuelve la lista de problemas; vacía = pasa.
function verificarConfigCuentas(options = {}) {
  const generatedFile = options.generatedFile
    || path.join(options.targetRoot || path.join(__dirname, ".."), "runtime", "editcore-cloud.generated.json");
  const problemas = [];
  if (!fs.existsSync(generatedFile)) {
    problemas.push(`no existe ${generatedFile} (la app empaquetada no podria iniciar sesion)`);
    return problemas;
  }
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(generatedFile, "utf8"));
  } catch {
    problemas.push(`${generatedFile} no es JSON valido`);
    return problemas;
  }
  const url = String(data?.url || "").replace(/\/+$/, "");
  const anonKey = String(data?.anonKey || "").trim();
  if (!/^https:\/\//.test(url)) problemas.push("la URL del servidor de cuentas falta o no es https en el archivo generado");
  if (!anonKey) problemas.push("la clave anon falta en el archivo generado");
  if (anonKey && looksLikeServiceRole(anonKey)) problemas.push("la clave del archivo generado es una service_role: no se empaqueta");
  const cfg = loadCloudConfig({ packaged: true, generatedFile, envFile: null, env: {} });
  if (!cfg.configured) {
    problemas.push(cfg.error || "loadCloudConfig (empaquetado) no queda configurado con el archivo generado");
  }
  return problemas;
}

function main() {
  const repoRoot = path.join(__dirname, "..");
  const targetRoot = process.argv[2] || repoRoot;
  const out = generarConfigCuentas({ repoRoot, targetRoot });
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  console.log(`Config de cuentas escrita en ${out} (${data.url})`);
}

if (require.main === module) {
  main();
}

module.exports = { generarConfigCuentas, verificarConfigCuentas };
