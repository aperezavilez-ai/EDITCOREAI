# EDITCOREAI — MANIFESTO DE AUTOCONOCIMIENTO

Versión producto: **5.8.6**. Este archivo es la fuente de verdad que el agente debe leer (vía system prompt) para saber qué es EDITCOREAI, qué puede hacer y qué no debe re-escanear.

## Qué es
IDE de escritorio Electron con agente embebido: chat, preview web, explorador, publicar (GitHub/Vercel/Supabase) y alimentación AI vía **ME AI**.

## Arquitectura de directorios (raíz del repo)
| Ruta | Rol |
|------|-----|
| `main.js` | Proceso principal Electron: IPC, preview, agente, bóveda `safeStorage` |
| `preload.js` | Bridge seguro `window.editcore*` |
| `renderer.js` / `index.html` / `styles.css` | UI |
| `patch-engine.js` | `applyPatch` + backups; actualiza ROADMAP/session-state |
| `project-path-policy.js` | Sandbox multi-root (proyecto + hermanos bajo padre workspace) |
| `runtime/` | Núcleo agente: tools, roadmap, session-state, vault, orchestrators |
| `runtime/cloud-vault-bridge.js` | Credenciales bóveda + deploy/provision |
| `runtime/session-state.js` | Caché árbol/mods → `.editcore/session-state.json` |
| `runtime/project-roadmap.js` | `ROADMAP.md` índice tokens |
| `runtime/workspace-siblings.js` | Mapa de carpetas hermanas (`D:\PROGRAMAS IA\…`) |
| `runtime/probe-endpoint.js` | Health HTTP local / proveedor |
| `runtime/fullstack-deploy.js` | Pipeline Publicar 1 clic + `project-infra.json` |
| `agent-core/` | Loop LLM / evidence |
| `multiagent-engine/` | Motor Autónomo Multiagente de EditCoreAI |
| `runtime/tools/` | Herramientas nativas del sistema (74 tools + skills) |
| `resources/ui-overlay/` | UI lean empaquetada + `rtk` |
| `.editcore/` | Memoria local del workspace activo |

## UI (layout)
- **Top bar**: Inicio, Proyectos, Nuevo, Guardar, Ventana+, Conexiones, Modelos, **Herramientas ▾**, **Conectar**, **Publicar**.
- **Herramientas**: Logs, Cerebro, Inspector (incluye salud/mantenimiento), Tema, Buscar versión, Recargar app.
- **Chat**: tabs, cola de prompts, progreso fullstack; auto-bind de proyecto activo.
- **Preview**: `<webview>` + URL bar; fondo sigue tema (`--ec-preview-bg`). Tabs **Web | Móvil | Código** (Monaco; webview se oculta, no se destruye).
- **Explorer**: árbol del proyecto activo; clic en archivo abre el editor Código.
- **Conexiones**: GitHub, Vercel, Supabase oficial, proveedor ME AI, SSH.
- **Branding**: launcher/runtime siempre EditCoreAI (`assets/logo.ico`); never Electron.

## Herramientas del agente (selección)
Disco: `list_files`, `read_file`, `search_files`, `write_file`, `replace_in_file` (lectura de hermanos OK; escritura fuera del activo requiere Acceso completo).
Workspace: `open_project`, `close_project`, `switch_project`.
Assets: `generate_image`, `generate_video` → `public/assets/`.
ERP: `create_project template=enterprise-erp-base`, `add_erp_module` (inventory|payroll|invoicing|crm).
Nube: `deploy_github`, `deploy_vercel`, `provision_supabase`, `provision_fullstack_project`, `publish_project`, `onboard_project`, `fullstack_deploy`. Modelos: ME AI en panel Modelos.
Diag: `probe_endpoint`, `test_local_api`, `project_discovery`, `codebase_map`.
Cerebro: `brain_skill`, `brain_search`, `brain_install_repo`; audit/heal vía `runtime/skill-registry.js`.
Bodega UI: usable sin proyecto abierto (no NPE `brainSnapshot`). Persistencia web/RAG automática + `run_e2e_pipeline` (reporte 0→100 en `.editcore/e2e-pipeline-report.md`).
Visión: paste/drop imágenes + auto-route multimodal. Clone: tool `clone_web_page` → React/Tailwind + golden `web-clone-base`.

## Bridges / IPC relevantes
- `secure-config:*` — bóveda
- `connections:*` — Conexiones (GitHub / Vercel / Supabase / SSH / Modelos)
- `cloud:*` — vault bridge tools
- `agent:*` / chat kernel — corridas
- `preview:*` — arranque preview
- `patch:apply` — parches con memoria ROADMAP

## Memoria / tokens (obligatorio)
1. **Step 0**: `ROADMAP.md` + `.editcore/session-state.json` (+ este manifiesto).
2. No reexplorar el repo entero si el índice cubre la pregunta.
3. Hermanos: rutas `../NombreHermano/...` bajo el padre del workspace.
4. Tras `applyPatch`/write OK, EditCore actualiza ROADMAP + session-state solo.
5. Chat-kernel: tras writes guarda `agent-last-run` (Undo All / Keep All / Review); no re-listar `.` si ya hay ROADMAP.

## Límites
- No inventar archivos ni secretos en el chat.
- Tokens de bóveda nunca se imprimen en claro.
- Supabase oficial ≠ proveedores de IA (DB vs modelos).
- Preview CORS: sesión `persist:editcore-browser` + proxy local `/__editcore_proxy__/`.

## Fase 2 — Microsoft Store (v5.4.5)
- **Canal de extraños por la Store**: Microsoft firma, aloja y actualiza el paquete MSIX; el canal NSIS + GitHub Releases queda para Luis.
- **Config `appx`** en package.json con identidad como placeholder declarado (`PENDIENTE-PARTNER-CENTER`): los valores reales salen de Partner Center y se pegan en `store-config.json`. `npm run dist:store` se niega a construir mientras quede un placeholder.
- **Activos de tienda** en `build-resources/appx/` (manifiesto: `STORE-ASSETS.md`); guía de publicación paso a paso: `STORE-PUBLISHING-GUIDE.md` (incluye capacidades declaradas con su porqué y qué pasa con los datos del usuario al desinstalar en cada canal).

## Fase 2, paso 2 — Primer arranque de un extraño (v5.4.6)
- **Guía de primer arranque en el chat** (`runtime/first-run-onboarding.js` + tarjeta en chat-home): quien instala desde la Store recibe un proyecto de ejemplo y un recorrido en la voz del agente. La marca vive en `userData/onboarding.json` (en_curso / completado / omitido); omitida o completada no vuelve a salir, y a medias se reanuda en el paso que falta.
- **Ejemplo empaquetado** en `ejemplo/` (landing de una panadería ficticia, sin dependencias, con su `.editcore/roadmap.json`): al primer arranque se copia a `Documentos\EditCoreAI\Proyectos` del usuario y el escáner lo descubre como cualquier proyecto. Nunca se trabaja sobre la copia empaquetada.
- **Los pasos avanzan solo con hechos**: la sesión se verifica en main contra `authManager`, el ejemplo debe quedar como proyecto activo, y la tarea del recorrido (titular nuevo + color principal nuevo) se comprueba en el disco de la copia antes de marcarse. Sin cuenta no hay callejón: la guía lo declara, el ejemplo queda creado y explorable, y el recorrido se reanuda al entrar.

## Corrección — La app empaquetada lleva su config de cuentas (v5.4.7)
- **Defecto cazado en la prueba del extraño (2026-12-14)**: la app instalada desde la Store no podía iniciar sesión («El servidor de cuentas no está configurado en esta instalación») porque el paquete salió sin `runtime/editcore-cloud.generated.json`: ningún constructor corría la generación y ninguna compuerta la verificaba. La app de diario no lo notaba porque corre desde la carpeta fuente y lee `.env.local`.
- **Corrección de raíz**: `scripts/build-store.js` y `scripts/build-windows.js` generan la config desde `.env.local` (lógica única en `scripts/write-cloud-config.js`, importable y con su CLI intacta) y la revalidan con `loadCloudConfig` en semántica empaquetada ANTES de electron-builder; si no queda configurada, la construcción se detiene con el motivo en español. La compuerta revalida aunque el archivo ya exista.
- **Batería** `test/cloud-config-build-gate.test.js`: generación desde fixture, rechazo sin archivo / con service_role / sin URL https, aceptación con fixture válido y presencia estructural del paso en ambos constructores antes de electron-builder.

## Corrección — La ruta de nube por sesión llega al agente (v5.4.8)
- **Defecto cazado en la repetición de la prueba del extraño (2026-12-14)**: con el login ya corregido, el agente de una instalación limpia respondió «[⚡EditCore Nexus]» con «Completado - 0 acciones - 0 archivos» dos veces. Causa leída en el código: en `renderer.js`, `isCloudUser()` estaba cableada a `return false`, así que los perfiles de nube por sesión (`cloudProviderProfiles()`, llave centinela hacia el ai-proxy — ruta que en main.js sí está completa) jamás se entregaban; el único perfil usable sin llave propia era Nexus local («local-no-key») y Auto caía ahí. La instalación de diario no lo sufre porque su config trae su llave directa propia (ruta admin).
- **Corrección de raíz**: `isCloudUser()` decide con estado real — sesión activa de EditCoreAI Y sin llave directa configurada ⇒ usuario de nube (perfiles `cloud:` del servidor vía ai-proxy); con llave directa propia ⇒ ruta directa intacta. La guía del primer arranque hereda la misma resolución porque manda por el chat normal del renderer.
- **Batería** `test/ruta-nube-sesion-v548.test.js`: tabla de verdad de la decisión (sin sesión ⇒ no nube; sesión sin llave ⇒ perfiles cloud sin Nexus; sesión con llave `sk-` ⇒ ruta directa intacta), resolución Auto en estado fresco con sesión eligiendo un perfil cloud y no Nexus, y pin de la herencia de la guía.

## Corrección — El renderer es dueño de su señal de sesión (v5.4.9)
- **Defecto cazado en la tercera repetición de la prueba del extraño (2026-12-14)**: la v5.4.8 volvió a responder «[⚡EditCore Nexus]» con «Completado - 0 acciones - 0 archivos». Causa leída en el código: `isCloudUser()` decidía con `haySesionEditCoreActiva()`, que lee `window.__editcoreSession`/`window.__editcoreRealSession` — variables que SOLO publica `refreshCreditsAndProfileUI()` de chat-home.js (el refresco de créditos de la pantalla de inicio). El chat de proyecto jamás pide la sesión a main, así que en la app empaquetada los turnos corrieron con la variable sin publicar ⇒ «sin sesión» ⇒ `loadProviderProfiles()` entregó los perfiles locales por defecto ⇒ Auto cayó a Nexus. La instalación de diario no lo sufre porque su llave directa enmascara el defecto. (La «instalación limpia» de las repeticiones además era el contenedor MSIX heredado de la ronda anterior: apartar `%APPDATA%` nunca tocó la app de la Store.)
- **Corrección de raíz**: el renderer es dueño de su señal de sesión — `iniciarSesionPropiaDelRenderer()` (primera instrucción de `boot()`) pide la sesión a main con `window.editcoreAuth.getSession()` y se suscribe a `onSessionChanged` para republicarla en cada cambio (login, logout, refresco); `publicarSesionDelRenderer()` publica con la forma de chat-home (autenticada ⇒ la sesión en `__editcoreRealSession` y en `__editcoreSession`; no autenticada ⇒ `null` en ambas). `haySesionEditCoreActiva()` lee primero esa señal propia (`sesionPropiaDelRenderer`, con `undefined` = «el puente aún no responde») y mantiene las variables de window como respaldo. Sin puente `editcoreAuth` (web/dev) no se toca nada y el comportamiento previo queda intacto. La tabla de verdad de la v5.4.8 queda idéntica.
- **Batería** `test/sesion-propia-renderer-v549.test.js`: escenario empaquetado con puente `editcoreAuth` doble controlable y sin publicación de chat-home (antes de que main responda no hay nube — el instante del defecto; al resolver la sesión ⇒ `isCloudUser()` true, perfiles solo `cloud:` y Auto elige un cloud, no Nexus), difusión de sesión y de logout por `session-changed`, llave `sk-` con sesión ⇒ ruta directa del admin intacta, y sin puente ⇒ sin excepción y respaldo de window funcionando.

## Novedad — Métricas de campo con presupuestos e higiene de arranque (v5.5.0)
- **Fase 3, Punto 1 — presupuestos medidos**: módulo nuevo `runtime/field-metrics.js` que registra localmente en `userData/field-metrics.jsonl` (append-only con rotación, jamás lanza: medir nunca tumba la app) tres eventos con versión — `arranque` (proceso → primera ventana visible, en el mismo hito que `startup:window-shown`), `memoria_reposo` (RSS/heap del proceso main a los 30 s de mostrar la ventana) y `primer_token` (por turno, desde el envío al modelo hasta el primer delta real, enganchado en los dos caminos de turno: `runtime/tools/provider.js` para el kernel y `callProvider()` de main, ambos vía `runtime/ai-core.js`). Presupuestos declarados en el módulo y juzgados por `evaluarPresupuestos()` sobre el registro más reciente de cada tipo: arranque ≤ 8,000 ms (contra la clase de regresión del arranque en blanco de ~2 min cazada en la prueba del extraño), memoria en reposo ≤ 600 MB de RSS, primer token ≤ 15,000 ms. Son valores iniciales a recalibrar con datos de campo. Sin red y sin reporte: el envío opt-in es el Punto 2 de la fase.
- **Higiene de arranque (cierre de la Fase 2)**: `ensureDirectUpstreamProfiles()` ya no resucita llaves — eliminadas la inyección desde `D:\PROGRAMAS IA\GAFCORE GATEWAY\tools\.meai-keys.local` (`gatewayToolsDir()`/`readLocalKeysFile()` fuera) y la inyección desde el entorno/`.env.local` en el arranque; la función conserva su otro trabajo (limpiar el residuo del gateway retirado de la bóveda). Los perfiles que el usuario ya tenga guardados no se tocan. Causa raíz de fondo: en la máquina de Luis esa resurrección hacía que la app de la Store arrancara como instalación de administrador (llave presente ⇒ nunca usuario de nube) y la prueba del extraño no pudiera pasar hasta desinstalar de verdad.
- **Texto fantasma fuera**: la guarda de cierre (`runtime/tools/nuevo/cierre.js`) ya no dice «El detalle del turno está en la contabilidad de abajo, tal como ocurrió» (esa contabilidad no existe); la frase de reemplazo no apunta a ningún lugar y los fallos del turno se siguen listando en la propia frase cuando existen.
- **Batería** `test/field-metrics-fase3.test.js`: escritura/lectura de registros, rotación con tope, violación sembrada detectada y registro dentro de presupuesto no marcado, el registro más reciente manda, fallo de escritura sin lanzar, y el aviso de primer token del lector real de streams (una sola vez, también con tool_call, e idéntico sin callback).

## Novedad — Reporte opt-in de errores (v5.6.0)
- **Fase 3, Punto 2 — reporte de errores propio y opt-in**: módulo nuevo `runtime/field-report.js`. Apagado de fábrica: la preferencia vive en `userData/field-report.json` y nace en `false`; el interruptor está en Configuración › General («Reportes anónimos de errores»). Sin opt-in no se encola ni se envía NADA; al desactivarlo, la cola pendiente se borra. Con opt-in, los fallos se encolan en `userData/field-events-queue.jsonl` (tope ~200 KB) y la cola se vacía al arrancar contra la tabla `public.field_events` de Supabase (migración `20261215120000_editcoreai_field_events.sql`, aplicada el 2026-12-15) vía PostgREST con la clave pública y RLS de solo-inserción: la app deja eventos, jamás los lee.
- **Qué viaja y qué no**: solo `tipo`, `version`, `superficie`, un `codigo` corto saneado (token de máx. 64: `http_500`, `TypeError`, la razón de Electron) y un `detalle` con únicamente números/booleanos. Los mensajes de error NUNCA viajan (pueden traer rutas y datos del usuario); el saneamiento está fijado por batería. Tipos: `crash` (uncaughtException/unhandledRejection de main), `renderer_caido` (render-process-gone), `turno_fallido` (kernel vía `setTurnoFallidoSink` en `runtime/tools/provider.js` y camino propio en `callProvider()`; el viraje del usuario `AGENT_STEER` no es fallo y no se reporta) y `presupuesto_excedido` (las violaciones que `evaluarPresupuestos()` del Punto 1 detecta tras la medición de memoria en reposo). Reportar jamás lanza: todo va envuelto y un fallo de red conserva la cola para el próximo arranque.
- **Batería** `test/field-report-fase3.test.js` (12 casos): opt-in apagado no encola ni envía, envío con la clave pública y vaciado solo con aceptación del servidor, conservación de la cola ante fallo de red o 500, opt-out que borra la cola, saneamiento de código y detalle, tope de cola, directorio imposible sin lanzar, y el aviso de turno fallido del camino kernel contra un endpoint muerto.

## Novedad — Panel de configuración: proyectos desplegables y tarjetas por control (v5.6.1)
- **Defecto juzgado en vivo por Luis sobre la v5.6.0 (2026-12-16), dos causas raíz**: (1) la lista PROYECTOS del panel de configuración se llenaba con todos los proyectos sin tope ni desplazamiento propio y aplastaba las CATEGORÍAS en ambos paneles; (2) `applyI18nLanguage()` etiquetaba las tarjetas del panel General **por posición** (`groupCards[0..2]`), así que al entrar la tarjeta de reportes de la v5.6.0 la pasada de idioma la rebautizó «Indexación Continua del Repositorio», a la de indexación la llamó «Permisos del Agente» y el panel mostró dos tarjetas de permisos — el interruptor de reportes quedó disfrazado e imposible de encontrar.
- **Corrección**: PROYECTOS es ahora un encabezado **desplegable** (`#settingsProjectsToggle`) que nace cerrado en cada apertura del panel y, abierto, la lista se desplaza dentro de su propia caja con altura máxima de 168 px (`.ec-settings-projects-box` con `max-height`/`overflow-y`, y la lista de categorías con `min-height: 0` para encogerse sin desaparecer). Las tarjetas del panel General se etiquetan **por su control** (`#settingsLangSelect`, `#settingsDeepIndexToggle`, `#chatHomeSettingsPerms`), nunca por posición.
- **Batería** `test/settings-panel-fase3.test.js` (7 casos): desplegable cerrado de fábrica con sus atributos ARIA, tope y desplazamiento de la caja, `min-height: 0` de la lista de categorías, cableado del desplegable, cierre al abrir el panel, y la prohibición fijada del etiquetado posicional `groupCards[n]`.

## Novedad — El turno fallido del pre-vuelo también se reporta (v5.6.2)
- **Hueco cazado en la prueba en vivo del Punto 2 (2026-12-16)**: el camino completo del reporte quedó probado en vivo (la primera fila real en `field_events` fue un `presupuesto_excedido` de arranque de la v5.6.1), pero el `turno_fallido` provocado sin internet NO llegó: sin conexión, el turno muere en el **pre-vuelo** — `authManager.getAccessToken()` lanza `AuthError NETWORK` dentro del handler `editcore:chat` — *antes* de llegar al proveedor, sin pasar ni por el sink del kernel ni por el gancho de `callProvider()`. Es el fallo más común del mundo real (quedarse sin conexión) y quedaba invisible.
- **Corrección de raíz**: ayudante `reportarTurnoFallidoMain(error)` en main.js, invocado en los catch de **ambos** handlers de chat (`editcore:chat` y `agent:run`), por donde escapa todo fallo del turno convertido en error para el usuario. Reporta `turno_fallido` con superficie `main` y el código saneado de siempre; el viraje del usuario (`AGENT_STEER`) y su cancelación (`AbortError`) no se reportan.
- **Batería**: `test/field-report-fase3.test.js` suma el caso del pre-vuelo (el ayudante existe, excluye viraje y cancelación, y está invocado exactamente en los dos catch).

## Novedad — El pre-vuelo que devuelve el fallo también lo reporta (v5.6.3)
- **Segundo hueco cazado en la prueba en vivo del Punto 2 (2026-12-16)**: con la v5.6.2 el turno sin internet tampoco dejó fila, y la sonda en la máquina de Luis lo discriminó — opt-in encendido y cola **vacía**: el evento jamás se encoló. Causa raíz: el pre-vuelo de créditos **devuelve** los fallos en vez de lanzarlos — `creditLedger.checkCanRun()` traga el error de red en su propio catch y el handler retorna `licenseBlockedRunResult` sin pasar por ningún catch ni gancho.
- **Corrección de raíz**: ayudante `reportarPreVueloFallido(access)` en main.js, invocado en los retornos tempranos de **ambos** handlers (`editcore:chat` y `agent:run`). Reporta `turno_fallido` solo ante fallos reales (NETWORK, SERVER y demás códigos de error); los estados de cuenta (`NO_SESSION`, `OUT_OF_CREDITS`, `ACCOUNT_SUSPENDED`) no son fallos de la app y no se reportan. Con esto, las cuatro formas en que un turno puede morir quedan cubiertas: proveedor del kernel (sink), proveedor propio (`callProvider`), excepción que escapa del handler (catch, v5.6.2) y retorno del pre-vuelo (v5.6.3).
- **Batería**: `test/field-report-fase3.test.js` suma el caso del pre-vuelo que devuelve (ayudante, conjunto de estados excluidos y las dos invocaciones exactas).

## Novedad — Los recuadros ya no se cortan (v5.8.6)
- **Causa raíz**: el estilo base de `dialog` trae `overflow: hidden` y `max-height`; los recuadros propios (conexión MCP y conexión clásica) no llevaban la envoltura desplazable que las demás ventanas sí tienen, así que su contenido se cortaba (juzgado en vivo por Luis en la v5.8.5 con el recuadro de Supabase). Ambos recuadros envuelven ahora su contenido en `.dlg-scroll` (scroll interno y márgenes) y en el recuadro clásico las rejillas de campos van **a una columna** para que ningún texto se apriete. La batería `conexiones-uniformes` lo fija.

## Novedad — TODAS las conexiones en filas compactas (v5.8.5)
- **La lista de Conexiones es solo filas**: Proveedores de IA, GitHub, Vercel, Supabase, Meta, TikTok y YouTube se ven exactamente como un conector MCP conectado — fila de una línea con logo, nombre y estado a la derecha. El formulario de cada una se **mudó sin reescribirse** al recuadro `#connEditDialog`, que se abre al darle clic a la fila (`setupConnRows`/`abrirConnEdit` en el renderer; las lecturas de campos son por documento vía `data-conn`, así que tokens, OAuth y guardado funcionan igual).
- **Batería**: `test/conexiones-uniformes.test.js` fija la mudanza (recuadro presente, las 7 filas declaradas, los campos se mueven con `appendChild`) además de los logos y el cableado intacto.

## Novedad — Catálogo MCP de 34 y filas compactas (v5.8.4)
- **El catálogo de Conectores MCP crece a 34, agrupado por categoría** (Productividad, Web, Desarrollo, Datos, Negocios, Comunicación, Diseño). Tercera oleada, cada paquete verificado en npm antes de entrar: Stripe, PayPal, Shopify (dev), HubSpot, Supabase (MCP), MongoDB, MySQL, Notion, Airtable, Todoist, Obsidian, Perplexity, EverArt, Figma, Cloudflare, Kubernetes, Azure y Twilio. Los datos de tipo argumento ahora honran `prefix` (Stripe pide `--api-key=`, Supabase `--access-token=`, MongoDB `--connectionString=`).
- **El proceso de conexión es el de los paneles conocidos**: clic en Conectar → se abre el recuadro del conector → al conectar, el recuadro se cierra y la fila queda **compacta de una línea** (logo, nombre y botón de estado «Conectado»/«desactivado»). El detalle del servidor y las acciones Activar/Desactivar y Quitar viven en el modo administrar del mismo recuadro (`abrirMcpManage`), que se abre al darle clic a una fila conectada — conectar todo ya no vuelve la lista interminable.
- **Batería**: `test/mcp-panel-conectores.test.js` fija la oleada (34 en 7 categorías), el prefijo de argumentos y las filas compactas con su recuadro de administrar.

## Novedad — Vista uniforme de Conexiones (v5.8.3)
- **Todo el modal de Conexiones se ve igual, sección por sección**: cada título lleva su **logo en la misma baldosa** (`.conn-logo`, 30px en `styles.css`) y el **indicador de estado a la derecha** — Proveedores de IA, GitHub, Vercel, Supabase, Meta, TikTok, YouTube y Conectores MCP; los logos de marca son los oficiales (GitHub, Vercel, Supabase, Meta, TikTok, YouTube) y el cajón de «Más Integraciones» (Cloudflare, Neon, AWS, API Personalizada) también cambió sus emojis por logos. Esta versión incluye además la segunda oleada del catálogo MCP (16 conectores, descrita en la sección v5.8.2).
- **Ningún campo ni botón cambió**: la mudanza es solo de presentación; `test/conexiones-uniformes.test.js` fija los logos por sección, la clase uniforme y la presencia intacta de cada `data-conn`, `data-service`, `data-social-*` e id que el renderer y main ya usan.

## Novedad — Segunda oleada del catálogo MCP: 16 conectores (v5.8.2)
- **El catálogo de Conectores MCP crece de 5 a 16.** Cada paquete nuevo se verificó en npm antes de entrar (nombre y publicación reales), para que ninguna tarjeta falle al conectar: **Playwright** y **Puppeteer** (navegador/Chrome, sin llave), **Context7** (documentación al día, sin llave), **Everything** (servidor de referencia de MCP, sin llave), **Firecrawl**, **Exa** y **Google Maps** (con la llave del usuario), **GitLab** (token personal), **Slack** (token del bot + equipo), **PostgreSQL** (cadena de conexión, lectura) y **Redis** (URL).
- Cada entrada trae su logo (marca oficial en GitLab, Slack, PostgreSQL, Redis, Google Maps y Puppeteer; glifo en color en el resto) y declara en `needs` exactamente el dato que pide su recuadro de conexión.
- **Batería**: `test/mcp-panel-conectores.test.js` fija la oleada (el catálogo lleva 16+ y cada entrada nueva es stdio por npx con su paquete en los argumentos).

## Novedad — Logos del catálogo MCP y recuadro de conexión (v5.8.1)
- **El catálogo de conectores MCP se presenta como en los paneles de conectores conocidos**: lista de filas con el **logo** de cada conector en baldosa redondeada (GitHub y Brave Search con su trazo oficial de marca; Archivos locales, Memoria y Razonamiento paso a paso con glifo propio en color), nombre y categoría. La lista de «Mis conectores» muestra el mismo logo junto a cada servidor; los servidores personalizados llevan un glifo genérico de enchufe.
- **Clic en un conector del catálogo abre su recuadro de conexión** (`#mcpConnectDialog`): logo, nombre, descripción y solo los datos que ese conector pide, con sus botones Cancelar/Conectar; al conectar, el recuadro se cierra y el conector aparece en «Mis conectores». Las tarjetas ya no muestran campos sueltos. El catálogo declara el logo por entrada (`icon`: marca con `path`+`color`, o glifo con `cuerpo`+`color`) en `runtime/mcp-catalog.js`.
- **Batería**: `test/mcp-panel-conectores.test.js` verifica además que cada entrada del catálogo trae logo completo (tipo, color hex y trazo) y que el recuadro existe y se abre desde las tarjetas.

## Novedad — Panel de Conectores MCP (v5.8.0)
- **El modal de Conexiones gana la sección «Conectores MCP — herramientas externas»**: el motor MCP ya existía (cliente stdio/HTTP, sesiones perezosas, herramientas `mcp_list_tools`/`mcp_invoke` del agente, config por proyecto en `.editcore/mcp.json` y config global en `userData/mcp.json`); lo que faltaba era la cara para administrarlo sin comandos de chat ni editar JSON a mano.
- **Registro global del usuario**: los conectores del panel viven en la config global (`userData/mcp.json`) y valen en todos los proyectos. `mcp-registry` suma `registerGlobalMcpServer` / `removeGlobalMcpServer` / `setGlobalMcpServerEnabled` / `listGlobalMcpServers` sobre el mismo constructor de entradas del registro por proyecto (que no cambió de comportamiento; sus entradas stdio ahora también conservan `env` y `enabled`). El puente honra el flag por servidor: un servidor **desactivado** no ofrece herramientas al agente y `mcp_invoke` lo rechaza declarándolo; `readMcpConfig` acepta `scope: "global"` para leer solo la config del usuario.
- **Catálogo curado** (`runtime/mcp-catalog.js`): Archivos locales, Memoria, Razonamiento paso a paso, Brave Search (llave propia) y GitHub remoto oficial (token propio) — solo comandos/URLs oficiales publicados; cada entrada declara en `needs` qué dato pide (argumento, variable de entorno o cabecera). El formulario «Servidor personalizado» conecta cualquier otro servidor MCP publicado (stdio con node/npx/npm o URL http(s)).
- **Seguridad del panel**: el estado que viaja al renderer jamás incluye las llaves (`env`/`headers`); solo declara si el servidor tiene llaves guardadas. IPC nuevo: `mcp:catalog`, `mcp:global-status` (con conteo de herramientas en vivo por servidor), `mcp:global-register`, `mcp:global-remove`, `mcp:global-set-enabled`, con sus puentes en preload.
- **Batería** `test/mcp-panel-conectores.test.js`: integridad del catálogo, ida y vuelta global completa, servidor real por stdio ofreciendo e invocando su herramienta, exclusión total del desactivado, no exposición de llaves, regresión del registro por proyecto y cableado en las cuatro superficies.

## Novedad — Actividad semanal anónima y cierre de resurrección de llaves (v5.7.0)
- **Actividad semanal (Fase 4)**: el reporte opt-in suma el tipo `actividad_semanal` — una sola señal por semana ISO y por instalación («esta instalación estuvo activa esta semana»), con solo el año y el número de semana, sin cuenta, sin identificador y sin contenido, bajo el mismo interruptor que los fallos. La deduplicación vive en el módulo (`ultimaActividad` en la preferencia, que ahora conserva sus claves al prender/apagar el interruptor) y el registro ocurre a los 30 s de app abierta, junto a la evaluación de presupuestos. Es la medición del criterio de la Fase 4 (10 instalaciones activas × 4 semanas) en el panel de campo, que gana la sección «Actividad semanal — Fase 4». La tabla `field_events` no cambió: su política ya admitía el tipo nuevo.
- **Cierre de resurrección de llaves a tiempo de turno** (el punto abierto declarado desde la v5.5.0): `pickMeaiKey` ya no cae a la llave del entorno ni de los `.env` — la llave sale solo del proveedor/perfiles que el llamador pasa, es decir del estado guardado. `ensureVisionRoute` ya no fabrica un candidato de visión con la llave del entorno: la ruta sale solo de los candidatos explícitos que los llamadores arman desde los perfiles de la bóveda (`fallbackProviderProfiles`); sin candidato no hay ruta y se declara `no-vision-candidate`. `resolveMeaiEnvKey` permanece exportada únicamente para la excepción de visión de Nexus en el adaptador protegido, que es diseño del dueño y no se toca. Nota de comportamiento: un perfil glm-5.2 solo ya no actúa como ruta de visión por la puerta del entorno (nunca pasaba el puntaje de visión); los perfiles con visión del estado (p. ej. claude-sonnet-4.6) siguen rutando igual.
- **Baterías**: `field-report-fase3` suma la actividad semanal (dedupe por semana ISO con fechas reales, marca que sobrevive al interruptor, enganche en main); `meai-single-key` fija que ni con el entorno cargado se resucita llave; `vision-intake` quedó reescrita a candidato explícito y con el caso sin candidato — y ya pasa también fuera de la máquina de Luis.

## Release v4.6.0 — Convergencia Total
- **Motor único consolidado**: Convergencia total de `agent:run` y `editcore:chat` sobre `ChatOrchestrator` del kernel; eliminación de despachadores duplicados y neutralización de adaptadores legados.
- **ME AI único**: Consolidación definitiva en `api.meai.cloud` con clave única protegida en bóveda/entorno, evitando duplicación de proveedores.
- **Web Portal saneado**: Retiro completo de endpoints legados de checkout, webhooks y chat server-side expuestos; verificación externa con respuesta 404 en rutas retiradas.
- **Balance y cobro corregidos**: Transacciones y saldo protegidos ante fallos de cobro de IA vía migración y ledger atómico.
- **Suite de pruebas**: 1067 tests automatizados en verde (0 fallos).

## EditCore Nexus v5 — Motor Neuronal Local Soberano (PROTEGIDO)
⚠️ **DIRECTIVA CRÍTICA PARA AGENTES Y CHATS EN EDITCOREAI:**
1. **Identidad Soberana Única:** EditCore Nexus v5 es el modelo fundacional y motor de IA local de 14 mil millones de parámetros (**14B**) ejecutándose en GPU NVIDIA GTX 1060 (6 GB) con split-offload en CPU. Está conectado a la carpeta hermana `D:\PROGRAMAS IA\EDITCORE-MODEL`.
2. **Archivos Protegidos (NO MODIFICAR NI ELIMINAR):**
   - `runtime/nexus-sidecar-manager.js`: Orquestador de arranque del servidor llama-server en puerto 11435 con flags `--flash-attn`, `--mmap` y modelo 14B por defecto.
   - `runtime/tools/nuevo/adaptador.js`: Contiene el **ADN Fast-Path** en `manejarChatNuevo` que responde a consultas sobre identidad, habilidades o modelo en < 2ms sin sobrecargar el prompt con esquemas de herramientas.
   - `runtime/tools/nuevo/textos.js`: Define `SISTEMA_NEXUS_V5`, `RESPUESTA_ADN_NEXUS_V5` y `esConsultaDeIdentidad`.
3. **Reglas de Oro Inmutables:**
   - PROHIBIDO alterar o saltarse el ADN Fast-Path de Nexus v5.
   - PROHIBIDO introducir nombres o marcas de modelos externos de terceros (ni Qwen, ni Kimi, ni Llama). La identidad soberana es exclusivamente **EditCore Nexus v5**.
   - PROHIBIDO reportar cifras dobles o infladas; la escala física y arquitectónica real es estrictamente **14B**.
   - PROHIBIDO romper o reescribir `runtime/nexus-sidecar-manager.js` durante refactorizaciones generales.