"use strict";

// ============================================================
// BATERIA FASE 2 (v5.4.5) — PAQUETE DE MICROSOFT STORE
// (a) La config de build declara appx + nsis con la forma que
//     la Store exige y la identidad como placeholder DECLARADO
//     (PENDIENTE-PARTNER-CENTER): nada de identidad falsa
//     presentada como real. La compuerta acepta el placeholder
//     marcado o el valor real con su forma, y exige que
//     package.json y store-config.json digan lo mismo.
// (b) El manifiesto de activos (STORE-ASSETS.md) cuadra con
//     los archivos reales de build-resources/appx/: nombre y
//     dimensiones exactas, sin huerfanos.
// El validador de identidad de scripts/build-store.js se
// prueba directo: con placeholders se niega (3 problemas),
// con valores reales de Partner Center pasa, y un publisher
// sin formato CN= se rechaza.
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appRoot = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, "package.json"), "utf8"));
const storeConfig = JSON.parse(fs.readFileSync(path.join(appRoot, "store-config.json"), "utf8"));
const { cargarIdentidadTienda, validarIdentidadTienda, MARCA_PLACEHOLDER } = require("../scripts/build-store");

function dimensionesPNG(ruta) {
  const buf = fs.readFileSync(ruta);
  assert.equal(buf.toString("ascii", 1, 4), "PNG", `${ruta} no es PNG`);
  return { ancho: buf.readUInt32BE(16), alto: buf.readUInt32BE(20) };
}

test("S1: config appx completa y canal nsis intacto", () => {
  const appx = pkg.build?.appx;
  assert.ok(appx, "falta build.appx en package.json");
  assert.equal(appx.applicationId, "EditCoreAI");
  assert.equal(appx.displayName, "EditCoreAI");
  assert.match(appx.backgroundColor, /^#[0-9a-fA-F]{6}$/);
  assert.ok(Array.isArray(appx.languages) && appx.languages.includes("es-ES"), "appx.languages debe incluir es-ES");
  for (const cap of ["runFullTrust", "internetClient", "privateNetworkClientServer"]) {
    assert.ok(appx.capabilities.includes(cap), `falta la capacidad ${cap}`);
  }
  // El canal directo de Luis no se toca:
  assert.ok(pkg.build.win.target.includes("nsis"), "win.target debe seguir incluyendo nsis");
  assert.equal(pkg.build.nsis.oneClick, false, "el instalador nsis debe ser asistido");
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, true);
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false, "los datos del usuario se conservan al desinstalar (declarado en la guia)");
  // Los activos de tienda y la plantilla de identidad no viajan dentro de la app:
  assert.equal(pkg.build.directories.buildResources, "build-resources");
  assert.ok(pkg.build.files.includes("!build-resources/**"), "build.files debe excluir build-resources/**");
  assert.ok(pkg.build.files.includes("!store-config.json"), "build.files debe excluir store-config.json");
  assert.equal(pkg.scripts["dist:store"], "node scripts/build-store.js");
  assert.equal(pkg.scripts["dist:win"], "node scripts/build-windows.js");
});

test("S2: identidad marcada como placeholder o con forma real, y consistente entre archivos", () => {
  const appx = pkg.build.appx;
  for (const campo of ["identityName", "publisher", "publisherDisplayName"]) {
    const enPkg = String(appx[campo] || "");
    const enConfig = String(storeConfig[campo] || "");
    assert.equal(enPkg, enConfig, `${campo}: package.json y store-config.json deben decir lo mismo`);
    const esPlaceholder = enPkg.includes(MARCA_PLACEHOLDER);
    const esReal = campo === "publisher" ? /^CN=\S+/.test(enPkg) : enPkg.length > 0;
    assert.ok(esPlaceholder || esReal, `${campo}: ni placeholder declarado ni valor con forma real: "${enPkg}"`);
  }
  assert.equal(storeConfig.applicationId, appx.applicationId);
});

test("S3: el validador de build-store se niega con placeholders y pasa con valores reales", () => {
  const identidad = cargarIdentidadTienda({});
  assert.equal(identidad.identityName, storeConfig.identityName);
  const problemas = validarIdentidadTienda(identidad);
  if (String(storeConfig.identityName).includes(MARCA_PLACEHOLDER)) {
    assert.equal(problemas.length, 3, `con placeholders deben ser 3 problemas: ${problemas.join(" | ")}`);
    assert.ok(problemas.every((p) => p.includes(MARCA_PLACEHOLDER)));
  } else {
    assert.deepEqual(problemas, [], "con la identidad real ya volcada no debe haber problemas");
  }
  const real = {
    identityName: "12345Publisher.EditCoreAI",
    publisher: "CN=11111111-2222-3333-4444-555555555555",
    publisherDisplayName: "EditCoreAI",
    applicationId: "EditCoreAI",
  };
  assert.deepEqual(validarIdentidadTienda(real), []);
  const sinCN = { ...real, publisher: "Editor Sin Formato" };
  assert.equal(validarIdentidadTienda(sinCN).length, 1);
  const porEnv = cargarIdentidadTienda({
    EDITCORE_STORE_IDENTITY_NAME: real.identityName,
    EDITCORE_STORE_PUBLISHER: real.publisher,
    EDITCORE_STORE_PUBLISHER_DISPLAY_NAME: real.publisherDisplayName,
  });
  assert.deepEqual(validarIdentidadTienda(porEnv), [], "las variables de entorno deben poder completar la identidad");
});

test("S4: el manifiesto de activos cuadra con los archivos reales", () => {
  const manifiesto = fs.readFileSync(path.join(appRoot, "STORE-ASSETS.md"), "utf8");
  const filas = [...manifiesto.matchAll(/\|\s*([A-Za-z0-9.-]+\.png)\s*\|\s*(\d+)×(\d+)\s*\|\s*presente\s*\|/g)];
  assert.ok(filas.length >= 16, `se esperaban >=16 activos presentes declarados, hay ${filas.length}`);
  const declarados = new Set();
  for (const [, nombre, ancho, alto] of filas) {
    declarados.add(nombre);
    const ruta = path.join(appRoot, "build-resources", "appx", nombre);
    assert.ok(fs.existsSync(ruta), `falta el activo declarado ${nombre}`);
    const dim = dimensionesPNG(ruta);
    assert.equal(dim.ancho, Number(ancho), `${nombre}: ancho ${dim.ancho} != declarado ${ancho}`);
    assert.equal(dim.alto, Number(alto), `${nombre}: alto ${dim.alto} != declarado ${alto}`);
  }
  const enDisco = fs.readdirSync(path.join(appRoot, "build-resources", "appx")).filter((f) => f.endsWith(".png"));
  for (const nombre of enDisco) {
    assert.ok(declarados.has(nombre), `activo en disco no declarado en STORE-ASSETS.md: ${nombre}`);
  }
});

test("S5: la fuente del canal nsis (logo.ico) esta completa", () => {
  const ico = fs.readFileSync(path.join(appRoot, "assets", "logo.ico"));
  const total = ico.readUInt16LE(4);
  const tamanos = [];
  for (let i = 0; i < total; i++) {
    tamanos.push(ico[6 + i * 16] || 256);
  }
  assert.ok(tamanos.includes(256), `logo.ico debe incluir el marco de 256: ${tamanos.join(",")}`);
  const fuente = dimensionesPNG(path.join(appRoot, "assets", "logo.png"));
  assert.deepEqual([fuente.ancho, fuente.alto], [512, 512], "la fuente de los activos de tienda es logo.png 512x512");
});
