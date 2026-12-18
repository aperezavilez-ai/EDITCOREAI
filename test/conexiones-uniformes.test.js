// ============================================================
// Conexiones uniformes — pedido de Luis (2026-12-18): TODAS las
// conexiones del modal deben verse iguales, las clasicas y las
// MCP, conectadas o no: logo en baldosa, nombre y el indicador
// de estado (conectar / conectado) a la derecha. Esta bateria
// fija (1) el logo en cada titulo de seccion, (2) la clase
// uniforme en styles.css y (3) que el cableado clasico quedo
// intacto: ningun data-conn, data-service, data-social-* ni id
// que el renderer y main ya usan desaparecio en la mudanza.
// ============================================================

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const css = fs.readFileSync(path.join(RAIZ, "styles.css"), "utf8");

function dialogoConexiones() {
  const inicio = html.indexOf('id="connectionsDialog"');
  const fin = html.indexOf('id="mcpConnectDialog"');
  assert.ok(inicio > -1 && fin > inicio, "el modal de Conexiones existe");
  return html.slice(inicio, fin);
}

test("1. cada seccion del modal lleva su logo en baldosa", () => {
  const dlg = dialogoConexiones();
  const titulos = dlg.match(/<div class="conn-section-title"[^>]*>[\s\S]*?<\/div>/g) || [];
  assert.ok(titulos.length >= 8, `titulos de seccion encontrados: ${titulos.length}`);
  for (const titulo of titulos) {
    assert.match(titulo, /class="conn-logo"/, `titulo con logo: ${titulo.slice(0, 90)}`);
    assert.match(titulo, /<svg /, "el logo es un SVG en linea");
  }
  assert.equal((dlg.match(/class="conn-logo"/g) || []).length, 8, "ocho baldosas: Proveedores, GitHub, Vercel, Supabase, Meta, TikTok, YouTube y MCP");
});

test("2. la clase uniforme vive en styles.css y el estado va a la derecha", () => {
  assert.match(css, /\.conn-logo\s*\{/, "existe .conn-logo");
  assert.match(css, /\.conn-logo\s*\{[^}]*width:\s*30px/, "la baldosa mide 30px en todas");
  assert.match(css, /\.conn-section-title\s*\{[^}]*display:\s*flex/, "el titulo es fila flexible");
  assert.match(css, /\.conn-section-title \.conn-status\s*\{\s*margin-left:\s*auto/, "el indicador de estado se va a la derecha");
});

test("3. el cableado clasico quedo intacto (campos, estados y botones)", () => {
  const dlg = dialogoConexiones();
  for (const campo of ["githubToken", "vercelToken", "supabaseUrl", "supabaseAnonKey", "supabaseServiceKey",
    "metaAppId", "metaAppSecret", "metaRedirectUri", "tiktokClientKey", "tiktokClientSecret", "tiktokRedirectUri",
    "googleClientId", "googleClientSecret", "googleRedirectUri"]) {
    assert.ok(dlg.includes(`data-conn="${campo}"`), `campo intacto: ${campo}`);
  }
  for (const servicio of ["github", "vercel", "supabase", "meta", "tiktok", "youtube"]) {
    assert.ok(dlg.includes(`data-service="${servicio}"`), `estado intacto: ${servicio}`);
  }
  for (const social of ["meta", "tiktok", "youtube"]) {
    assert.ok(dlg.includes(`data-social-connect="${social}"`), `boton social intacto: ${social}`);
    assert.ok(dlg.includes(`data-social-complete="${social}"`), `completar social intacto: ${social}`);
    assert.ok(dlg.includes(`data-social-code="${social}"`), `codigo social intacto: ${social}`);
  }
  for (const id of ["openAiProvidersFromConnBtn", "toggleAddConnectionBtn", "saveDynamicServiceBtn",
    "detectConnectionsBtn", "validateConnectionsBtn", "saveConnectionsBtn", "closeConnectionsBtn",
    "mcpPanelSection", "mcpConnectedList", "mcpCatalogList", "addConnectionCatalog", "dynamicServiceForm"]) {
    assert.ok(dlg.includes(`id="${id}"`), `id intacto: ${id}`);
  }
});

test("5. las clasicas son filas compactas como Buzzy: el formulario vive en el recuadro", () => {
  const renderer = fs.readFileSync(path.join(RAIZ, "renderer.js"), "utf8");
  assert.match(html, /id="connEditDialog"/, "existe el recuadro de la conexion clasica");
  assert.match(html, /id="connEditPanels"/, "el recuadro guarda los formularios mudados");
  assert.match(renderer, /function setupConnRows/, "el renderer compacta las filas al abrir Conexiones");
  assert.match(renderer, /function abrirConnEdit/, "el clic en la fila abre su recuadro");
  assert.match(renderer, /setupConnRows\(\);/, "la compactacion se invoca junto al panel MCP");
  for (const id of ["proveedores", "github", "vercel", "supabase", "meta", "tiktok", "youtube"]) {
    assert.ok(renderer.includes(`id: "${id}"`), `fila compacta declarada: ${id}`);
  }
  assert.match(renderer, /panel\.appendChild\(hijo\)/, "los campos se mudan, no se reescriben");
});

test("6. los recuadros no se cortan: envoltura con scroll y campos a una columna", () => {
  // El dialog base trae overflow:hidden + max-height (styles.css):
  // sin .dlg-scroll el contenido de un recuadro propio se corta,
  // como juzgo Luis en vivo en la v5.8.5 (textos e indicaciones
  // cortados en el recuadro de Supabase).
  assert.match(css, /\.dlg-scroll\s*\{[^}]*overflow-y:\s*auto/, "la envoltura .dlg-scroll existe y scrollea");
  assert.match(css, /#connEditDialog \.conn-grid,[^}]*grid-template-columns:\s*1fr/, "en el recuadro clasico las rejillas van a una columna");
  const mcpDlg = html.slice(html.indexOf('id="mcpConnectDialog"'), html.indexOf('id="connEditDialog"'));
  assert.match(mcpDlg, /class="dlg-scroll"/, "el recuadro MCP tambien lleva la envoltura");
  const connDlg = html.slice(html.indexOf('id="connEditDialog"'), html.indexOf("<!-- Models dialog -->"));
  assert.match(connDlg, /class="dlg-scroll"/, "el recuadro clasico lleva la envoltura");
});

test("4. el cajon de Mas Integraciones tambien perdio los emojis por logos", () => {
  const dlg = dialogoConexiones();
  for (const servicio of ["cloudflare", "neon", "aws", "custom"]) {
    const m = dlg.match(new RegExp(`data-add-service="${servicio}"[^>]*>([\\s\\S]*?)</button>`));
    assert.ok(m, `opcion presente: ${servicio}`);
    assert.match(m[1], /<svg /, `opcion con logo SVG: ${servicio}`);
  }
});
