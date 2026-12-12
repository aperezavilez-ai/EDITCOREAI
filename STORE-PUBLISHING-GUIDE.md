# EditCoreAI — Guía de publicación en Microsoft Store (Fase 2)

Ruta elegida por Luis (2026-12-11): la firma y la actualización para usuarios
extraños van por la **Microsoft Store**. El registro de desarrollador es
gratuito y Microsoft firma, aloja y actualiza el paquete MSIX. El canal
directo NSIS + GitHub Releases queda como está, para Luis.

Esta guía se ejecuta sin improvisar: cada valor que la Store exige sale de
Partner Center y se pega en `store-config.json`. Mientras la identidad sea un
placeholder (`PENDIENTE-PARTNER-CENTER`), el paquete de tienda NO se construye:
`scripts/build-store.js` se detiene con el aviso exacto de qué falta.

---

## Paso 1 — Cuenta de Partner Center (una sola vez, gratis)

1. Entra a https://partner.microsoft.com/dashboard con la cuenta Microsoft
   de Luis e inscríbete en el programa de aplicaciones de Windows
   (cuenta individual; el registro ya no cobra la cuota única de antes).
2. Completa la verificación de identidad que pida Microsoft.

## Paso 2 — Reservar el nombre y obtener la identidad

1. En Partner Center: **Apps and games → New product → MSIX or PWA app**.
2. Reserva el nombre **EditCoreAI**. Si estuviera tomado, detente y avisa:
   el nombre de la ficha y el `applicationId` deben casar, y eso se decide
   con Luis, no se improvisa un nombre parecido.
3. Abre la ficha creada → **Product management → Product identity**. Ahí
   están los tres valores reales que la Store asigna a ESTE producto:
   - `Package/Identity/Name` → es el **identityName**.
   - `Package/Identity/Publisher` → es el **publisher** (formato `CN=...`).
   - `Package/Properties/PublisherDisplayName` → es el
     **publisherDisplayName**.

## Paso 3 — Volcar la identidad en el repo

Edita `store-config.json` (raíz del repo) y sustituye los tres placeholders
por los valores del paso 2, carácter por carácter. No toques `applicationId`
(`EditCoreAI`) salvo que el nombre reservado haya cambiado.
Alternativa: define las variables de entorno `EDITCORE_STORE_IDENTITY_NAME`,
`EDITCORE_STORE_PUBLISHER` y `EDITCORE_STORE_PUBLISHER_DISPLAY_NAME`
(tienen prioridad sobre el archivo).

## Paso 4 — Construir el paquete de tienda (en el Windows de Luis)

```powershell
cd 'D:\PROGRAMAS IA\EDITCOREAI'
npm run dist:store
```

`scripts/build-store.js` valida la identidad (sin placeholders, publisher
con formato `CN=...`), invoca electron-builder con el target `appx` y deja el
paquete en `release\` (`EDITCOREAI-Store.appx`, más el `.appxupload` si
electron-builder lo emite). La primera construcción puede requerir las
herramientas de Windows SDK que electron-builder descarga; se hace en la
máquina de Luis, no en la VM de desarrollo.

## Paso 5 — Subir y pasar certificación

1. En la ficha de Partner Center: **Packages → Upload** y sube el paquete
   generado en el paso 4.
2. Completa la ficha: descripción en español, categoría, clasificación por
   edades (cuestionario IARC), precio (gratis) y las capturas de pantalla
   (ver `STORE-ASSETS.md`: mínimo 1 de 1366×768 o superior, de la app real).
3. Declara las capacidades tal como van en el paquete (abajo están, con su
   porqué: la certificación pregunta en especial por `runFullTrust`).
4. Envía a certificación. Microsoft firma el paquete aprobado: el usuario
   final instala desde la Store sin advertencia de editor desconocido, y
   las actualizaciones llegan solas por la propia Store.

---

## Capacidades declaradas en el paquete (y su porqué)

Declaradas en `build.appx.capabilities` de `package.json`. Solo las que la
app usa de verdad:

| Capacidad | Porqué |
|---|---|
| `runFullTrust` | EditCoreAI es una Win32 completa empaquetada: lee y escribe proyectos en cualquier carpeta que el usuario abra, lanza procesos hijos (git, node, el motor multiagente de Python, el sidecar local) y ejecuta comandos del usuario. Sin full trust el paquete no puede hacer nada de eso. |
| `internetClient` | Salidas HTTPS del producto: proveedor de IA (ME AI), GitHub, Vercel y Supabase Cloud oficial (cuentas y despliegues). |
| `privateNetworkClientServer` | La app levanta servidores locales (preview del proyecto) y habla con servicios en 127.0.0.1 / red local: el sidecar local en el puerto 11435 y la pila local de cuentas en 127.0.0.1:55321. En MSIX el loopback y la red privada vienen bloqueados sin esta capacidad. |

## Datos del usuario y desinstalación (declarado)

**Dónde vive cada cosa:**

| Dato | Ubicación | ¿De quién es? |
|---|---|---|
| Configuración de la app, sesiones y bóveda cifrada (safeStorage) | `%APPDATA%\EditCoreAI` (userData de Electron) | Del usuario |
| Proyectos y su memoria `.editcore/` | Las carpetas de proyecto que el usuario elige | Del usuario |
| Programa instalado (canal NSIS) | Carpeta elegida en el instalador asistido | De la app |
| Programa y datos (canal Store/MSIX) | Contenedor del paquete que gestiona Windows | Mixto, lo gestiona Windows |

**Canal NSIS:** el instalador es asistido (no oneClick): permite elegir
carpeta y crea accesos directos en escritorio y menú inicio. Al desinstalar
se retiran el programa y los accesos directos; con
`deleteAppDataOnUninstall: false` los datos de `%APPDATA%\EditCoreAI` y los
proyectos **se conservan** (borrarlos sin preguntar destruiría la bóveda y
la memoria del usuario). Quien quiera un borrado total elimina a mano la
carpeta `%APPDATA%\EditCoreAI`; sus proyectos quedan donde siempre estuvieron.

**Canal Store (MSIX):** al desinstalar desde Windows se retira el paquete y
su contenedor de datos de aplicación automáticamente; los proyectos del
usuario, que viven fuera del contenedor, no se tocan.
