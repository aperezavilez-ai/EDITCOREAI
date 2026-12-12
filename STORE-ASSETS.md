# EditCoreAI — Manifiesto de activos de tienda (Microsoft Store / MSIX)

Fuente de verdad de los activos gráficos del paquete de tienda. La batería
`test/store-package-gate.test.js` contrasta esta tabla contra los archivos
reales: nombre, carpeta y dimensiones en píxeles deben cuadrar.

Fuente original: `assets/logo.png` (512×512, esfera negra con el cubo EC en
blanco) y `assets/logo.ico` (16/32/48/64/128/256, completo para el canal NSIS).
Los activos de tienda se derivaron de `assets/logo.png` (logo centrado sobre
fondo negro `#000000`, que es el `backgroundColor` declarado en la config
`appx`). Para regenerarlos: redimensionar la fuente a cada tamaño de la tabla
y componer sobre negro; el badge es la silueta blanca (canal alfa) del logo.

## Activos del paquete MSIX (carpeta `build-resources/appx/`)

electron-builder toma los activos appx de `build-resources/appx/` (la carpeta
`build/` está en .gitignore; por eso viven en `build-resources/`, declarado en
`build.directories.buildResources` de package.json).

| Archivo | Tamaño (px) | Estado |
|---|---|---|
| Square44x44Logo.png | 44×44 | presente |
| Square44x44Logo.scale-200.png | 88×88 | presente |
| Square71x71Logo.png | 71×71 | presente |
| Square71x71Logo.scale-200.png | 142×142 | presente |
| Square150x150Logo.png | 150×150 | presente |
| Square150x150Logo.scale-200.png | 300×300 | presente |
| Square310x310Logo.png | 310×310 | presente |
| Square310x310Logo.scale-200.png | 620×620 | presente |
| Wide310x150Logo.png | 310×150 | presente |
| Wide310x150Logo.scale-200.png | 620×300 | presente |
| StoreLogo.png | 50×50 | presente |
| StoreLogo.scale-200.png | 100×100 | presente |
| BadgeLogo.png | 24×24 | presente |
| BadgeLogo.scale-200.png | 48×48 | presente |
| SplashScreen.png | 620×300 | presente |
| SplashScreen.scale-200.png | 1240×600 | presente |

## Activos SOLO de la ficha de Partner Center (no van en el paquete)

Estos se suben a mano en Partner Center al crear la ficha; no los genera
electron-builder y NO existen todavía en el repo:

| Activo | Tamaño (px) | Estado |
|---|---|---|
| Capturas de pantalla de la app (mínimo 1, recomendado 4+) | 1366×768 o superior | FALTA — las toma Luis de la app real |
| Logo de la ficha (opcional, si difiere del paquete) | 300×300 | FALTA — reutilizable Square310x310Logo si Luis lo acepta |

## Canal NSIS (sin cambios)

| Archivo | Estado |
|---|---|
| assets/logo.ico (16–256) | presente, completo |
| assets/logo.png (512×512) | presente (fuente de los activos de tienda) |
| assets/logo.svg | presente (fuente vectorial) |
