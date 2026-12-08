# ============================================================
# APLICAR CORRECCION 4 - DIETA DEL TURNO PARA EL MODELO PROPIO
# (decision de Luis, 2026-11-24). Descarga los 3 archivos
# corregidos, verifica conteos, sintaxis y las baterias
# C4 + C3 + C1 + C2 + hibrido, EN SERIE (las baterias apartan
# el .env de la raiz al correr y no deben pisarse entre si).
# Se detiene si algo no cuadra y dice que salida pegar.
# (Sin acentos a proposito: PowerShell 5.1 y la codificacion.)
# ============================================================
$ErrorActionPreference = "Continue"
function Falla($t) { Write-Host ""; Write-Host "DETENIDO - $t" -ForegroundColor Red; Write-Host "Pega esta salida completa en el chat y no sigas."; exit 1 }

if (-not (Test-Path ".\package.json") -or -not (Test-Path ".\runtime\tools\nuevo\adaptador.js")) {
  Falla "no estoy en la carpeta de EditCoreAI. Corre: cd 'D:\PROGRAMAS IA\EDITCOREAI'"
}

$archivos = @(
  @{ Url = "https://muse.ai/files/1460310000498683/2445160382957629/u9xo44roo418wuo99bxa2quq/adaptador.js"; Destino = ".\runtime\tools\nuevo\adaptador.js"; Lineas = 1122 },
  @{ Url = "https://muse.ai/files/1460310000498683/3720631964744528/p4ie2eecre8lc9kbjdtt0fpf/textos.js"; Destino = ".\runtime\tools\nuevo\textos.js"; Lineas = 255 },
  @{ Url = "https://muse.ai/files/1460310000498683/1130082643203663/l579vmk8dsf7g3w9620fta90/nexus-dieta-correccion4.test.js"; Destino = ".\test\nexus-dieta-correccion4.test.js"; Lineas = 218 }
)

Write-Host "=== Respaldando y descargando los archivos corregidos ==="
foreach ($a in $archivos) {
  if (Test-Path $a.Destino) { Copy-Item $a.Destino "$($a.Destino).bak-c4" -Force }
  Invoke-WebRequest -Uri $a.Url -OutFile $a.Destino -UseBasicParsing
}

Write-Host "=== Conteos (esperado: 1122 / 255 / 218) ==="
foreach ($a in $archivos) {
  $n = (Get-Content $a.Destino).Count
  Write-Host "$($a.Destino) = $n"
  if ($n -ne $a.Lineas) { Falla "el conteo de $($a.Destino) no cuadra: la descarga no llego completa." }
}

Write-Host "=== Sintaxis (2 archivos de codigo) ==="
foreach ($a in $archivos[0..1]) {
  node --check $a.Destino
  if ($LASTEXITCODE -ne 0) { Falla "error de sintaxis en $($a.Destino)." }
  Write-Host "OK: $($a.Destino)"
}

Write-Host "=== Bateria C4 - dieta local (esperado: pass 5, fail 0) ==="
node --test test\nexus-dieta-correccion4.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria C4 no quedo en verde." }

Write-Host "=== Bateria C3 - blindaje de independencia (esperado: pass 6, fail 0) ==="
node --test test\nexus-propio-correccion3.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria C3 no quedo en verde: la Correccion 3 se habria roto." }

Write-Host "=== Bateria C1 - blindaje de ruteo (esperado: pass 8, fail 0) ==="
node --test test\nexus-ruteo-correccion1.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria C1 no quedo en verde." }

Write-Host "=== Bateria C2 - blindaje de subagentes (esperado: pass 7, fail 0 - tarda ~10 s) ==="
node --test test\nexus-subagentes-correccion2.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria C2 no quedo en verde: la Correccion 2 se habria roto." }

Write-Host "=== Bateria de ruteo hibrido (esperado: pass 1, fail 0) ==="
node --test test\nexus-hybrid-routing.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria de ruteo hibrido no quedo en verde." }

Write-Host ""
Write-Host "============================================================"
Write-Host "CORRECCION 4 APLICADA Y VERIFICADA EN ESTA MAQUINA."
Write-Host "Juicio en vivo (esta vez empieza con un encargo chico):"
Write-Host "1. Cierra la app por completo y abrela de nuevo; dale"
Write-Host "   ~1 minuto a que el modelo propio cargue."
Write-Host "2. Abre AI ANALYTICS y pidele a Nexus SOLO esto:"
Write-Host "     lista los archivos de la raiz del proyecto y dime"
Write-Host "     que es cada carpeta y cada archivo principal"
Write-Host "3. Nexus debe LLAMAR la herramienta de listar (ya no"
Write-Host "   cerrar con pasos en cero) y responder con la lista"
Write-Host "   real del proyecto. Si eso sale, repetimos el encargo"
Write-Host "   de los tres frentes."
Write-Host "============================================================"
