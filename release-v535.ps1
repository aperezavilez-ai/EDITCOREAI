# ============================================================
#  RELEASE v5.3.5 - CIERRE DE EDITCOREAI (SE CORRE)
#  Commit de la Correccion 2 + bump de version en TODA la huella
#  + suite + build (instalador y lanzador raiz) + paridad + push
#  Se detiene ante CUALQUIER fallo y dice exactamente donde.
# ============================================================
$ErrorActionPreference = "Stop"
$vieja = "5.3.4"; $viejaL = "5.3.4.0"
$nueva = "5.3.5"; $nuevaL = "5.3.5.0"

function Falla($msg) { Write-Host ""; Write-Host "DETENIDO: $msg" -ForegroundColor Red; exit 1 }

Write-Host "=== RELEASE v5.3.5 - EDITCOREAI ===" -ForegroundColor Cyan
Write-Host "Este proceso reconstruye el instalador y el lanzador raiz."
Read-Host "Cierra la app de EditCoreAI por completo y pulsa Enter para seguir"

# --- 0. Carpeta y estado git --------------------------------
if (-not (Test-Path ".\package.json")) { Falla "no estoy en la raiz del repo EDITCOREAI" }
$rama = (git rev-parse --abbrev-ref HEAD).Trim()
Write-Host "Rama actual: $rama"
if ($rama -ne "main") { Falla "la rama no es main ($rama); no sigo" }
git fetch origin | Out-Null
$local  = (git rev-parse HEAD).Trim()
$remoto = (git rev-parse origin/main).Trim()
if ($local -ne $remoto) { Falla "HEAD local y origin/main difieren; hay que sincronizar antes (local=$local remoto=$remoto)" }
Write-Host "Git sincronizado con origin/main en $local"

# Los 7 archivos de la Correccion 2 deben estar presentes
$c2 = @(
  "runtime/tools/nuevo/subagentes.js",
  "runtime/tools/nuevo/adaptador.js",
  "runtime/tools/nuevo/textos.js",
  "runtime/tools/nuevo/turno.js",
  "runtime/tools/parallel-delegate.js",
  "runtime/tools/index.js",
  "test/nexus-subagentes-correccion2.test.js"
)
foreach ($f in $c2) { if (-not (Test-Path $f)) { Falla "falta un archivo de la Correccion 2: $f" } }
Write-Host "Correccion 2 presente (7/7 archivos)."

# --- 1. Bump de version en toda la huella --------------------
function Bump($archivo, $de, $a) {
  $ruta = (Resolve-Path $archivo).Path
  $t = [IO.File]::ReadAllText($ruta, [Text.Encoding]::UTF8)
  if (-not $t.Contains($de)) { Falla "no encontre '$de' en $archivo" }
  $t = $t.Replace($de, $a)
  [IO.File]::WriteAllText($ruta, $t, (New-Object Text.UTF8Encoding($false)))
  Write-Host "  bump: $archivo"
}
Write-Host "Aplicando bump $vieja -> $nueva ..."
Bump "package.json"                    $viejaL $nuevaL
Bump "package.json"                    "`"version`": `"$vieja`"" "`"version`": `"$nueva`""
Bump "package-lock.json"               "`"version`": `"$vieja`"" "`"version`": `"$nueva`""
Bump "runtime/security-shield.js"      $vieja $nueva
Bump "test/security-shield.test.js"    $vieja $nueva
Bump "scripts/EditCoreAiRootLauncher.cs" $viejaL $nuevaL
Bump "scripts/EditCoreAiRootLauncher.cs" "InformationalVersion(`"$vieja`")" "InformationalVersion(`"$nueva`")"
Bump "EDITCORE-MANIFEST.md"            "**$vieja**" "**$nueva**"
# El portal quedo en 5.3.3 en la release anterior: se corrige a 5.3.5
Bump "web-portal/package.json"         "`"version`": `"5.3.3`"" "`"version`": `"$nueva`""
Bump "web-portal/index.html"           "js-app-version`">5.3.3<" "js-app-version`">$nueva<"

# Verificacion del barrido: ningun 5.3.4 en la huella de texto
$restos = git grep -n "5\.3\.4" -- package.json package-lock.json runtime/security-shield.js test/security-shield.test.js scripts/EditCoreAiRootLauncher.cs EDITCORE-MANIFEST.md web-portal
if ($restos) { Write-Host $restos; Falla "quedan restos de $vieja en la huella" }
Write-Host "Barrido limpio: ningun $vieja en la huella."

# --- 2. Sintaxis + baterias (en serie) -----------------------
Write-Host "Chequeo de sintaxis..."
foreach ($f in @("runtime/security-shield.js") + $c2[0..5]) {
  node --check $f; if ($LASTEXITCODE -ne 0) { Falla "sintaxis en $f" }
}
function Bateria($archivo, $esperados, $nombre) {
  $ErrorActionPreference = "Continue"
  $salida = node --test $archivo 2>&1 | Out-String
  if ($salida -match "pass (\d+)") { $p = [int]$Matches[1] } else { Falla "bateria $nombre sin resumen" }
  if ($salida -match "fail (\d+)") { $f = [int]$Matches[1] } else { $f = 0 }
  Write-Host "  $nombre -> pass $p / fail $f"
  if ($p -ne $esperados -or $f -ne 0) { Falla "bateria $nombre no dio $esperados/0" }
}
Write-Host "Baterias en serie..."
Bateria "test/nexus-subagentes-correccion2.test.js" 7 "Correccion 2"
Bateria "test/nexus-ruteo-correccion1.test.js"     8 "Correccion 1 (blindaje)"
Bateria "test/nexus-hybrid-routing.test.js"        1 "Ruteo hibrido (blindaje)"
Bateria "test/security-shield.test.js"             8 "Security shield"

# --- 3. Suite completa (base conocida: 23 fallos) ------------
Write-Host "Suite completa (puede tardar unos minutos)..."
$ErrorActionPreference = "Continue"
$suite = npm test 2>&1 | Out-String
$ErrorActionPreference = "Stop"
if ($suite -match "pass (\d+)") { $sp = [int]$Matches[1] } else { Falla "suite sin resumen de pass" }
if ($suite -match "fail (\d+)") { $sf = [int]$Matches[1] } else { Falla "suite sin resumen de fail" }
Write-Host "  suite -> pass $sp / fail $sf (base conocida: 23 fallos)"
if ($sf -gt 23) { Falla "la suite tiene $sf fallos, mas que la base de 23: hay una regresion" }
Write-Host "Suite sin regresiones."

# --- 4. Build: instalador + lanzador raiz --------------------
Write-Host "Construyendo instalador y lanzador raiz (npm run dist:win)..."
npm run dist:win
if ($LASTEXITCODE -ne 0) { Falla "dist:win fallo" }
if (-not (Test-Path ".\dist\EDITCOREAI-Setup.exe")) { Falla "no aparecio dist\EDITCOREAI-Setup.exe" }
$tam = [math]::Round((Get-Item ".\dist\EDITCOREAI-Setup.exe").Length / 1MB, 1)
Write-Host "  instalador: dist\EDITCOREAI-Setup.exe ($tam MB)"

# --- 5. Paridad de version -----------------------------------
$verExe = (Get-Item ".\EDITCOREAI.exe").VersionInfo.FileVersion
Write-Host "  lanzador raiz EDITCOREAI.exe: $verExe"
if ($verExe -ne $nuevaL) { Falla "paridad rota: el lanzador raiz dice $verExe y la version es $nuevaL" }
$verPkg = (Get-Content ".\package.json" -Raw | ConvertFrom-Json).version
if ($verPkg -ne $nueva) { Falla "package.json dice $verPkg" }
Write-Host "Paridad OK: app $verPkg = lanzador $verExe."

# --- 6. Commit + push ----------------------------------------
$archivos = $c2 + @(
  "aplicar-correccion2.ps1",
  "package.json", "package-lock.json",
  "runtime/security-shield.js", "test/security-shield.test.js",
  "scripts/EditCoreAiRootLauncher.cs", "EDITCORE-MANIFEST.md",
  "EDITCOREAI.exe",
  "web-portal/package.json", "web-portal/index.html"
)
foreach ($f in $archivos) { if (Test-Path $f) { git add -- $f } }
git commit -m "release: v5.3.5 - motor de subagentes reales Nexus (Correccion 2) y cierre en todas las areas"
if ($LASTEXITCODE -ne 0) { Falla "git commit fallo" }
git push origin main
if ($LASTEXITCODE -ne 0) { Falla "git push fallo" }
$head = (git rev-parse --short HEAD).Trim()
Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " v5.3.5 COMITEADA Y SUBIDA - commit $head" -ForegroundColor Green
Write-Host " Instalador listo en dist\EDITCOREAI-Setup.exe ($tam MB)" -ForegroundColor Green
Write-Host " FALTA SOLO: publicar ese instalador en el repo" -ForegroundColor Green
Write-Host " EDITCOREAI-releases (release v5.3.5) y desplegar el portal." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
