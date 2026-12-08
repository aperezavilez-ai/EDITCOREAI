// Bateria de SUPERFICIE de CineditCore (reescrita el
// 2026-12-02). La superficie cambio por orden de Luis: el
// panel de pasos (formularios que creaban por botones) se
// retiro — "no quiero lo que ya hiciste" — y la forma de
// trabajar es la de Buzzy: el chat dirige con el director
// y esta superficie es el AREA DE TRABAJO (el tablero) que
// muestra los elementos que el chat va creando. La bateria
// vigila las dos direcciones: que el tablero y sus puentes
// existan, y que los formularios de pasos NO vuelvan.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const leer = (p) => fs.readFileSync(path.join(raiz, p), "utf8");

test("S-1: la puerta abre el tablero y los formularios de pasos ya no existen", () => {
  const html = leer("index.html");
  assert.ok(html.includes('id="welcomeStudioBtn"'), "falta la tarjeta de CineditCore");
  assert.ok(html.includes("CineditCore"), "falta el nombre comercial CineditCore");
  assert.ok(html.includes('id="estudioPanel"'), "falta la seccion de la superficie");
  assert.ok(html.includes('id="estudioTablero"'), "falta el tablero (area de trabajo)");
  assert.ok(html.includes('id="estudioTableroContenido"'), "falta el contenido del tablero");
  // El lienzo visual (2026-12-02): barra de chips, acciones
  // rapidas que hablan con el director y el lienzo mismo.
  // El lienzo limpio tipo Buzzy: controles flotantes
  // minimos y las pildoras de accion al pie. Nada de
  // cabeceras, tiras de datos ni formularios sobre el
  // lienzo: todo se maneja desde el chat.
  assert.ok(html.includes("estudio-canvas-top"), "faltan los controles flotantes del lienzo");
  assert.ok(html.includes("estudio-pildoras"), "faltan las pildoras de accion al pie del lienzo");
  assert.ok(!html.includes('id="estudioProyecto"'), "la ruta del proyecto como texto no vive sobre el lienzo");
  assert.ok(!html.includes('id="estudioChips"'), "la tira de datos no vive sobre el lienzo");
  assert.ok(!html.includes("estudio-head"), "la cabecera de pagina no vive sobre el lienzo");
  // La pantalla partida tipo Buzzy: el hueco donde vive la
  // conversacion junto al lienzo, en la misma pantalla.
  assert.ok(html.includes('id="estudioChatSlot"'), "falta el hueco de la conversacion en la vista de cine");
  assert.ok(html.includes("estudio-canvas-col"), "falta la columna del lienzo en la pantalla partida");
  for (const id of ["estudioAccionPreparar", "estudioAccionProducir", "estudioAccionMontar"]) {
    assert.ok(html.includes(`id="${id}"`), `falta la accion rapida ${id} del lienzo`);
  }
  for (const id of ["estudioCambiarProyecto", "estudioNuevoProyectoBtn", "estudioReiniciarBtn", "estudioCerrarBtn", "estudioZoom"]) {
    assert.ok(html.includes(`id="${id}"`), `falta el control ${id} de la cabecera`);
  }
  // El «Actualizar» del tablero se retiro por orden de Luis
  // (2026-12-03): solo repintaba el tablero y parecia el
  // boton de aplicar cambios, que es el de recargar la app
  // en la barra del chat. Si vuelve, vuelve la confusion.
  assert.ok(!html.includes("estudioRecargarBtn"), "el boton Actualizar del tablero volvio a index.html");
  // Los formularios de pasos se retiraron: si vuelven, la
  // forma de trabajar vuelve a ser la que Luis rechazo.
  for (const id of ["estudioSteps", "estudioPaso1", "estudioPaso2", "estudioPaso3", "estudioPaso4", "estudioGuionTexto", "estudioGuionFile", "estudioBibliaLista", "estudioStoryboardTabla", "estudioAprobarBtn", "estudioFormato", "estudioCalidad", "estudioDuracion", "estudioCasting", "estudioEstilo", "estudioRetratosBtn", "estudioFotogramasBtn", "estudioGuionDetectado"]) {
    assert.ok(!html.includes(`id="${id}"`), `el formulario retirado ${id} volvio a index.html`);
  }
});

test("S-2: el puente preload expone editcoreEstudio con los 7 metodos", () => {
  const pre = leer("preload.js");
  assert.ok(pre.includes('exposeInMainWorld("editcoreEstudio"'), "falta el puente editcoreEstudio");
  for (const m of ["resumen", "detectarGuiones", "usarArchivo", "cargarGuion", "leerGuion", "guardarBiblia", "guardarStoryboard", "aprobarStoryboard", "guardarAjustes"]) {
    assert.ok(pre.includes(`${m}:`), `falta el metodo ${m} en el puente`);
    assert.ok(pre.includes(`estudio:${m.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}`) || pre.includes(`"estudio:${m}"`), `falta el canal del metodo ${m}`);
  }
});

test("S-3: main registra los canales estudio:* sobre el modulo", () => {
  const main = leer("main.js");
  assert.ok(main.includes('require("./runtime/estudio-video")'), "main no carga el modulo del Estudio");
  for (const ch of ["estudio:resumen", "estudio:detectar-guiones", "estudio:usar-archivo", "estudio:cargar-guion", "estudio:leer-guion", "estudio:guardar-biblia", "estudio:guardar-storyboard", "estudio:aprobar-storyboard", "estudio:guardar-ajustes"]) {
    assert.ok(main.includes(`ipcMain.handle("${ch}"`), `falta el canal ${ch} en main`);
  }
});

test("S-4: el renderer pinta el tablero desde el estado y el ruteo sigue blindado", () => {
  const ren = leer("renderer.js");
  const html = leer("index.html");
  assert.ok(ren.includes("mostrarPanelEstudio"), "el renderer no abre la superficie");
  assert.ok(ren.includes("welcomeStudioBtn"), "la puerta no esta cableada en el renderer");
  assert.ok(ren.includes("renderTableroEstudio(r);"), "cargarEstudio debe pintar el tablero");
  assert.ok(ren.includes("function renderTableroEstudio"), "falta el pintor del tablero");
  assert.ok(!ren.includes("function renderEstudio"), "el pintor de pasos debe estar retirado");
  assert.ok(ren.includes("estudioTableroContenido"), "el tablero no tiene contenedor en el renderer");
  for (const seccion of ["Personajes · ", "Locaciones · ", "Storyboard · ", "Montaje final"]) {
    assert.ok(ren.includes(seccion), `falta el carril ${seccion} del lienzo`);
  }
  // El lienzo visual: tarjetas con la imagen dominante, el
  // marcador honesto cuando la foto no esta en el disco y
  // las acciones rapidas que mandan al director en el chat.
  assert.ok(ren.includes("lienzo-card"), "las piezas del lienzo son tarjetas visuales");
  assert.ok(ren.includes("La foto no está en el disco"), "una foto perdida se declara en su tarjeta, nunca el icono roto del navegador");
  assert.ok(ren.includes("estudioAccionRapida"), "las acciones rapidas del lienzo deben estar cableadas");
  // La pantalla partida: el chat se mueve al panel al
  // abrir y vuelve a su sitio al cerrar.
  assert.ok(ren.includes("estudioMoverChatAlPanel"), "al abrir CineditCore el chat debe mudarse junto al lienzo");
  assert.ok(ren.includes("estudioRestaurarChat"), "al cerrar, el chat debe volver a su sitio en el IDE");
  const cssL2 = leer("styles.css");
  assert.ok(cssL2.includes(".estudio-chat-slot"), "faltan los estilos de la columna de conversacion");
  const cssL = leer("styles.css");
  assert.ok(cssL.includes(".estudio-lienzo"), "faltan los estilos del lienzo");
  assert.ok(cssL.includes("radial-gradient"), "el lienzo lleva el fondo de puntos de un tablero creativo");
  assert.ok(ren.includes("estudioUrlImagen"), "las tarjetas deben pintar imagenes locales del proyecto (file://)");
  assert.ok(ren.includes("estudioFotogramaDesactualizado"), "el tablero debe detectar cuando una foto de la biblia cambio y un fotograma quedo anterior");
  assert.ok(ren.includes('padStart(2, "0")'), "los clips del tablero se nombran T##-C##");
  assert.ok(ren.includes("estudioAbrirZoom"), "el renderer debe abrir la foto a vista completa al hacerle clic");
  assert.ok(html.includes("estudioZoom"), "la superficie debe tener la vista completa (zoom)");
  // El estado sigue guardando procedencia y error por clip.
  const modulo = leer("runtime/estudio-video.js");
  assert.ok(modulo.includes("fotogramaRef"), "el modulo debe guardar la procedencia del fotograma en el estado");
  assert.ok(modulo.includes("fotogramaError"), "el estado guarda el error del fotograma que falta, visible en su tarjeta");
  // Los motores juzgados no se tocan: Kontext compone,
  // Wan anima el fotograma, face-swap y PuLID fuera.
  const imgGen = leer("runtime/image-gen.js");
  assert.ok(imgGen.includes("fal-ai/flux-pro/kontext/max/multi"), "el fotograma se compone multi-referencia con Kontext");
  assert.ok(imgGen.includes("fal-ai/wan-25-preview/image-to-video"), "el video del clip nace del fotograma con Wan image-to-video");
  assert.ok(imgGen.includes("generateViaFalImage"), "el motor de imagenes debe saber generar via fal");
  assert.ok(!imgGen.includes("fal-ai/face-swap"), "el face-swap salio: no es el mecanismo de las plataformas de cine");
  assert.ok(!imgGen.includes("flux-pulid"), "PuLID fuera de raiz: es un modelo de retrato y destruia la escena (juzgado en vivo)");
  assert.ok(leer("main.js").includes("estudio:generar-imagen"), "main debe atender estudio:generar-imagen");
  assert.ok(leer("preload.js").includes("reiniciar"), "el puente debe exponer reiniciar");
  assert.ok(leer("main.js").includes("estudio:reiniciar"), "main debe atender estudio:reiniciar");
  // BLINDAJE DEL RUTEO (inamovible, 2026-12-02): cada carga
  // reafirma la marca de cine y la verifica en voz alta.
  assert.ok(ren.includes("r?.esCine"), "el ruteo debe mandar por la IDENTIDAD de cine, no solo por el estado");
  assert.ok(leer("main.js").includes("estudio:marcar-cine"), "main debe atender estudio:marcar-cine");
  assert.ok(ren.includes("BLINDAJE DEL RUTEO"), "el blindaje del ruteo debe seguir declarado en cargarEstudio");
  assert.ok(ren.includes("no quedo marcado como de cine"), "si la marca de cine falla, la superficie debe decirlo en voz alta");
  assert.ok(ren.includes("estudioAbrirSiEsProduccion"), "falta el ruteo de apertura por tipo de proyecto");
  assert.ok((ren.match(/estudioAbrirSiEsProduccion\(\)/g) || []).length >= 3, "el ruteo debe colgar de Recientes y de Abrir proyecto");
  const css = leer("styles.css");
  assert.ok(css.includes(".estudio-panel"), "faltan los estilos de la superficie");
  const bloquePanel = css.slice(css.indexOf(".estudio-panel {"), css.indexOf(".estudio-panel {") + 220);
  assert.ok(bloquePanel.includes("top: 36px"), "la superficie debe nacer bajo la barra de la app");
  assert.ok(css.includes(".estudio-pj-foto"), "falta el retrato de personaje");
  assert.ok(css.includes(".estudio-tablero"), "faltan los estilos del tablero");
  assert.ok(css.includes(".estudio-item"), "faltan los estilos de las tarjetas del tablero");
});

test("S-7: las rutas de foto del estado se resuelven contra el proyecto y se codifican", () => {
  const js = leer("renderer.js");
  const i = js.indexOf("function estudioUrlImagen");
  assert.ok(i >= 0, "falta estudioUrlImagen");
  const cuerpo = js.slice(i, js.indexOf("\n}", i));
  // El estado guarda rutas relativas al proyecto: sin
  // resolverlas contra la raiz, la URL apuntaba a la raiz
  // del disco y ninguna foto abria (juicio de Luis,
  // 2026-12-02: ni con Actualizar ni recargando).
  assert.ok(cuerpo.includes("state.projectRoot"), "la ruta relativa no se resuelve contra el proyecto");
  assert.ok(cuerpo.includes("encodeURIComponent"), "la URL no codifica espacios ni acentos");
});

test("S-8: el tablero vive — se refresca al cerrar cada turno; el «Actualizar» retirado no vuelve", () => {
  const js = leer("renderer.js");
  // El tablero vivo: el cierre de un turno con el panel
  // abierto repinta el lienzo (lo creado en el chat
  // aterriza solo). El boton «Actualizar» se retiro por
  // orden de Luis (2026-12-03): solo repintaba y se
  // confundia con el de aplicar cambios; su listener y su
  // confirmacion en la barra se fueron con el.
  assert.ok(js.includes("[TABLERO VIVO"), "falta el refresco del tablero al cerrar el turno");
  assert.ok(js.includes('if (!$("estudioPanel")?.hidden) cargarEstudio()'), "el refresco no esta condicionado al panel abierto");
  assert.ok(!js.includes("estudioRecargarBtn"), "el listener del «Actualizar» retirado volvio al renderer");
  assert.ok(!js.includes("Tablero actualizado:"), "la confirmacion del boton retirado volvio al renderer");
});

test("S-6: la superficie de cine habla el tema de la app — sin colores fijos en su CSS", () => {
  const css = leer("styles.css");
  const cola = css.slice(css.indexOf("/* [PANEL DE VIDEO"));
  // Solo se toleran el blanco del texto sobre el acento y
  // el negro del fondo de video: son las dos constantes
  // que la propia app usa igual en todos sus temas.
  const hexes = [...new Set(cola.match(/#[0-9a-fA-F]{3,8}\b/g) || [])].filter((h) => !["#fff", "#000"].includes(h.toLowerCase()));
  assert.deepEqual(hexes, [], `colores fijos en el CSS de CineditCore: ${hexes.join(", ")}`);
  assert.ok(!cola.includes("color-scheme"), "la superficie no fuerza esquema: lo manda el tema activo");
  assert.ok(cola.includes("var(--ec-bg)"), "el fondo de la superficie sale del tema");
  assert.ok(cola.includes("var(--ec-text)"), "el texto de la superficie sale del tema");
});

test("S-5: toda funcion estudio* llamada en el renderer esta definida ahi (ningun renombre deja sitios huerfanos)", () => {
  const ren = leer("renderer.js");
  const definidas = new Set();
  for (const m of ren.matchAll(/function (estudio[A-Za-z]+)\s*\(/g)) definidas.add(m[1]);
  for (const m of ren.matchAll(/const (estudio[A-Za-z]+)\s*=/g)) definidas.add(m[1]);
  const huerfanas = new Set();
  for (const m of ren.matchAll(/(?<![A-Za-z0-9_.])(estudio[A-Za-z]+)\s*\(/g)) {
    if (!definidas.has(m[1])) huerfanas.add(m[1]);
  }
  assert.deepEqual([...huerfanas], [], `llamadas sin definicion: ${[...huerfanas].join(", ")}`);
});
