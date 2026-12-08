# ============================================================
# APLICAR CORRECCION 3 - NEXUS INDEPENDIENTE (MODELO PROPIO)
# (decision de Luis, 2026-11-24). Descarga los 7 archivos
# corregidos, verifica conteos, sintaxis y las baterias
# C3 + C1 + C2 + hibrido, EN SERIE (las baterias apartan el
# .env de la raiz al correr y no deben pisarse entre si).
# Se detiene si algo no cuadra y dice que salida pegar.
# (Sin acentos a proposito: PowerShell 5.1 y la codificacion.)
# ============================================================
$ErrorActionPreference = "Continue"
function Falla($t) { Write-Host ""; Write-Host "DETENIDO - $t" -ForegroundColor Red; Write-Host "Pega esta salida completa en el chat y no sigas."; exit 1 }

if (-not (Test-Path ".\package.json") -or -not (Test-Path ".\runtime\tools\nuevo\adaptador.js")) {
  Falla "no estoy en la carpeta de EditCoreAI. Corre: cd 'D:\PROGRAMAS IA\EDITCOREAI'"
}

$archivos = @(
  @{ Url = "https://muse.ai/files/1460310000498683/1696944675333549/i41eej48imbc7mldcmkj0dkn/adaptador.js"; Destino = ".\runtime\tools\nuevo\adaptador.js"; Lineas = 1091 },
  @{ Url = "https://muse.ai/files/1460310000498683/1834871924397665/tt1su856ybbcxucoqfgmr0g5/nexus-sidecar-manager.js"; Destino = ".\runtime\nexus-sidecar-manager.js"; Lineas = 176 },
  @{ Url = "https://muse.ai/files/1460310000498683/2746247905810109/graia4dc4b8fx9vdvqkq1hlg/nexus-continuous-learner.js"; Destino = ".\runtime\nexus-continuous-learner.js"; Lineas = 60 },
  @{ Url = "https://muse.ai/files/1460310000498683/2365010884299520/9xxeu1b80j4yoh8nwce4967n/voice-stt.js"; Destino = ".\runtime\voice-stt.js"; Lineas = 436 },
  @{ Url = "https://muse.ai/files/1460310000498683/2378961222637602/4rqkvuhijtd92akdcitk7iih/nexus-propio-correccion3.test.js"; Destino = ".\test\nexus-propio-correccion3.test.js"; Lineas = 297 },
  @{ Url = "https://muse.ai/files/1460310000498683/1470056391122016/t3n6lqxps140cxeg3y7lot8b/nexus-ruteo-correccion1.test.js"; Destino = ".\test\nexus-ruteo-correccion1.test.js"; Lineas = 188 },
  @{ Url = "https://muse.ai/files/1460310000498683/1885198076147882/a6ewa09vwd1kr2e381iu172q/nexus-hybrid-routing.test.js"; Destino = ".\test\nexus-hybrid-routing.test.js"; Lineas = 43 }
)

Write-Host "=== Respaldando y descargando los archivos corregidos ==="
foreach ($a in $archivos) {
  if (Test-Path $a.Destino) { Copy-Item $a.Destino "$($a.Destino).bak-c3" -Force }
  Invoke-WebRequest -Uri $a.Url -OutFile $a.Destino -UseBasicParsing
}

Write-Host "=== Conteos (esperado: 1091 / 176 / 60 / 436 / 297 / 188 / 43) ==="
foreach ($a in $archivos) {
  $n = (Get-Content $a.Destino).Count
  Write-Host "$($a.Destino) = $n"
  if ($n -ne $a.Lineas) { Falla "el conteo de $($a.Destino) no cuadra: la descarga no llego completa." }
}

Write-Host "=== Sintaxis (4 archivos de codigo) ==="
foreach ($a in $archivos[0..3]) {
  node --check $a.Destino
  if ($LASTEXITCODE -ne 0) { Falla "error de sintaxis en $($a.Destino)." }
  Write-Host "OK: $($a.Destino)"
}

Write-Host "=== Bateria C3 - Nexus independiente (esperado: pass 6, fail 0) ==="
node --test test\nexus-propio-correccion3.test.js 2>&1 | Select-Object -Last 8
if ($LASTEXITCODE -ne 0) { Falla "la bateria C3 no quedo en verde." }

Write-Host "=== Bateria C1 - ruteo re-apuntado (esperado: pass 8, fail 0) ==="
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
Write-Host "CORRECCION 3 APLICADA Y VERIFICADA EN ESTA MAQUINA."
Write-Host "Juicio en vivo:"
Write-Host "1. Cierra la app por completo y abrela de nuevo. Al abrir,"
Write-Host "   la app ahora enciende SOLA tu modelo propio (serve.py"
Write-Host "   con el checkpoint v4). Dale ~1 minuto a que cargue en"
Write-Host "   CPU antes del primer mensaje. Si tu ventana del servidor"
Write-Host "   sigue abierta, tambien vale: la app lo detecta y no"
Write-Host "   levanta otro."
Write-Host "2. Abre un proyecto (AI ANALYTICS sirve) y pidele a Nexus"
Write-Host "   un encargo con varios frentes SIN palabras magicas:"
Write-Host "     revisa el proyecto completo: su estructura, su"
Write-Host "     seguridad y sus datos, y dime como esta cada frente"
Write-Host "3. Nexus debe repartir el trabajo entre especialistas y"
Write-Host "   responder SOLO desde tu modelo local, sin Groq. La"
Write-Host "   primera respuesta puede tardar: genera en CPU."
Write-Host "4. La carpeta del modelo: con esta correccion aplicada,"
Write-Host "   ya puedes renombrar EDITCORE-MODEL a EDITCORE NEXUS V5"
Write-Host "   cuando quieras - la app encuentra la casa del modelo"
Write-Host "   con cualquiera de los dos nombres."
Write-Host "============================================================"
