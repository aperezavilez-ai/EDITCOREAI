"use strict";

// Construccion del paquete de Microsoft Store (MSIX/appx) de EditCoreAI.
//
// La identidad del paquete (identityName, publisher, publisherDisplayName)
// la asigna Microsoft en Partner Center al reservar el nombre; NO se inventa
// en el repo. Vive en store-config.json (plantilla con placeholders
// declarados) o en variables de entorno EDITCORE_STORE_* (prioridad mayor).
// Mientras quede un placeholder, este script se detiene ANTES de construir
// y dice exactamente que falta: un paquete con identidad falsa no pasaria
// la certificacion y presentaria como real algo que no lo es.
//
// La construccion appx se hace en el Windows de Luis (electron-builder
// necesita el SDK de Windows); en otra plataforma el script valida la
// identidad y se detiene con el aviso declarado.

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const appRoot = path.resolve(__dirname, "..");
const MARCA_PLACEHOLDER = "PENDIENTE-PARTNER-CENTER";

function cargarIdentidadTienda(env = process.env, raiz = appRoot) {
  let archivo = {};
  const rutaConfig = path.join(raiz, "store-config.json");
  if (fs.existsSync(rutaConfig)) {
    archivo = JSON.parse(fs.readFileSync(rutaConfig, "utf8"));
  }
  const tomar = (envNombre, campo) => {
    const deEnv = String(env[envNombre] || "").trim();
    if (deEnv) return deEnv;
    return String(archivo[campo] || "").trim();
  };
  return {
    identityName: tomar("EDITCORE_STORE_IDENTITY_NAME", "identityName"),
    publisher: tomar("EDITCORE_STORE_PUBLISHER", "publisher"),
    publisherDisplayName: tomar("EDITCORE_STORE_PUBLISHER_DISPLAY_NAME", "publisherDisplayName"),
    applicationId: tomar("EDITCORE_STORE_APPLICATION_ID", "applicationId") || "EditCoreAI",
  };
}

function validarIdentidadTienda(identidad) {
  const problemas = [];
  for (const campo of ["identityName", "publisher", "publisherDisplayName"]) {
    const valor = String(identidad?.[campo] || "");
    if (!valor) {
      problemas.push(`${campo}: vacio (falta el valor real de Partner Center)`);
    } else if (valor.includes(MARCA_PLACEHOLDER)) {
      problemas.push(`${campo}: sigue siendo el placeholder ${MARCA_PLACEHOLDER} (pega el valor real de Partner Center en store-config.json)`);
    }
  }
  if (identidad?.publisher && !identidad.publisher.includes(MARCA_PLACEHOLDER)
    && !/^CN=.+/.test(identidad.publisher)) {
    problemas.push("publisher: debe tener el formato CN=... que entrega Partner Center");
  }
  if (identidad?.applicationId && !/^[A-Za-z][A-Za-z0-9.-]*$/.test(identidad.applicationId)) {
    problemas.push("applicationId: solo letras, numeros, punto y guion, empezando por letra");
  }
  return problemas;
}

function construirPaqueteTienda() {
  const identidad = cargarIdentidadTienda();
  const problemas = validarIdentidadTienda(identidad);
  if (problemas.length) {
    console.error("[dist:store] Identidad de tienda incompleta; NO se construye el paquete:");
    for (const p of problemas) console.error(`  - ${p}`);
    console.error("[dist:store] Pasos: Partner Center -> reservar EditCoreAI -> Product identity -> pegar los valores en store-config.json (ver STORE-PUBLISHING-GUIDE.md).");
    process.exit(1);
  }
  if (process.platform !== "win32") {
    console.error("[dist:store] Identidad valida, pero el paquete appx solo se construye en Windows (electron-builder necesita el SDK de Windows). Corre npm run dist:store en el Windows de Luis.");
    process.exit(1);
  }
  // Config de cuentas: el paquete debe llevar runtime/editcore-cloud.generated.json
  // o la app instalada no puede iniciar sesion. Se genera desde .env.local y se
  // revalida con la semantica de la app empaquetada ANTES de electron-builder.
  const { generarConfigCuentas, verificarConfigCuentas } = require("./write-cloud-config");
  try {
    generarConfigCuentas();
  } catch (error) {
    console.error(`[dist:store] Config de cuentas no generada; NO se construye el paquete: ${error.message}`);
    process.exit(1);
  }
  const problemasConfig = verificarConfigCuentas();
  if (problemasConfig.length) {
    console.error("[dist:store] Compuerta de config de cuentas FALLIDA; NO se construye el paquete:");
    for (const p of problemasConfig) console.error(`  - ${p}`);
    process.exit(1);
  }
  const builder = require.resolve("electron-builder/out/cli/cli.js", { paths: [appRoot] });
  const args = [
    builder, "--win", "appx", "--x64",
    `-c.appx.identityName=${identidad.identityName}`,
    `-c.appx.publisher=${identidad.publisher}`,
    `-c.appx.publisherDisplayName=${identidad.publisherDisplayName}`,
    `-c.appx.applicationId=${identidad.applicationId}`,
  ];
  const result = spawnSync(process.execPath, args, { cwd: appRoot, stdio: "inherit", shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  const paquete = path.join(appRoot, "release", "EDITCOREAI-Store.appx");
  if (!fs.existsSync(paquete)) throw new Error(`No se genero ${paquete}.`);
  console.log(`Paquete de tienda listo: ${paquete}`);
  console.log("Siguiente paso: subirlo en Partner Center (ficha de EditCoreAI -> Packages -> Upload). Ver STORE-PUBLISHING-GUIDE.md.");
}

if (require.main === module) {
  construirPaqueteTienda();
}

module.exports = { cargarIdentidadTienda, validarIdentidadTienda, MARCA_PLACEHOLDER };
