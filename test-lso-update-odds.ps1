# Test LSO - Actualización de Odds
Write-Host ''
Write-Host '========================================' -ForegroundColor Cyan
Write-Host 'TEST LSO - ACTUALIZACION DE ODDS' -ForegroundColor Cyan
Write-Host '========================================' -ForegroundColor Cyan
Write-Host ''

# Paso 1: Obtener un evento existente con odds
Write-Host '[Paso 1: Obtener evento existente con odds]' -ForegroundColor Yellow
$queryGetOdd = "SELECT e.external_id, e.home_team, e.away_team, o.home, o.draw, o.away, o.version FROM events e JOIN odds o ON e.id = o.event_id LIMIT 1;"
$result = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core -e $queryGetOdd 2>$null | Select-Object -Skip 1

if (-not $result) {
    Write-Host '  [X] No hay eventos con odds en la BD' -ForegroundColor Red
    Write-Host '    Ejecuta primero: .\test-lso-generate.ps1' -ForegroundColor Yellow
    exit 1
}

$tab = [char]9
$columns = $result -split $tab
$externalId = $columns[0]
$homeTeam = $columns[1]
$awayTeam = $columns[2]
$oldHome = [decimal]$columns[3]
$oldDraw = [decimal]$columns[4]
$oldAway = [decimal]$columns[5]
$oldVersion = [int]$columns[6]

Write-Host '  [OK] Evento obtenido:' -ForegroundColor Green
Write-Host ('     ' + $homeTeam + ' vs ' + $awayTeam) -ForegroundColor Gray
Write-Host ('     External ID: ' + $externalId) -ForegroundColor Gray
Write-Host ('     Odds: Home=' + $oldHome + ' Draw=' + $oldDraw + ' Away=' + $oldAway + ' (version ' + $oldVersion + ')') -ForegroundColor Gray

# Paso 2: Calcular nuevas odds
Write-Host ''
Write-Host '[Paso 2: Calcular nuevas odds]' -ForegroundColor Yellow
$newHome = [math]::Round($oldHome + 0.15, 2)
$newDraw = [math]::Round($oldDraw - 0.10, 2)
$newAway = [math]::Round($oldAway + 0.20, 2)

Write-Host '  [OK] Nuevas odds calculadas' -ForegroundColor Green
Write-Host ('     Home=' + $newHome + ' Draw=' + $newDraw + ' Away=' + $newAway) -ForegroundColor Gray

# Paso 3: Publicar manualmente a través del adapter
Write-Host ''
Write-Host '[Paso 3: Publicando odds actualizados a RabbitMQ]' -ForegroundColor Yellow

# Copiar script a lso-adapter
Copy-Item .\scripts\publish-odd-update.js .\lso-adapter\publish-odd-update.js -Force

cd lso-adapter
$output = node publish-odd-update.js $externalId $newHome $newDraw $newAway 2>&1
cd ..

# Limpiar archivo temporal
Remove-Item .\lso-adapter\publish-odd-update.js -Force -ErrorAction SilentlyContinue

if ($output -match "SUCCESS") {
    Write-Host '  [OK] Odd publicado correctamente' -ForegroundColor Green
} else {
    Write-Host '  [X] Error publicando:' -ForegroundColor Red
    Write-Host ('  ' + $output) -ForegroundColor Red
    exit 1
}

# Paso 4: Esperar procesamiento
Write-Host ''
Write-Host '[Paso 4: Esperando procesamiento]' -ForegroundColor Yellow
Write-Host '  Esperando 5 segundos...' -ForegroundColor Gray
Start-Sleep -Seconds 5

# Paso 5: Verificar actualización
Write-Host ''
Write-Host '[Paso 5: Verificar actualizacion en MySQL]' -ForegroundColor Yellow
$queryVerify = "SELECT o.home, o.draw, o.away, o.version, o.updated_at FROM odds o JOIN events e ON o.event_id = e.id WHERE e.external_id = '" + $externalId + "';"
$resultVerify = docker exec wlsb-mysql mysql -u wlsb_user -pwlsb_secret wlsb_core -e $queryVerify 2>$null | Select-Object -Skip 1

if (-not $resultVerify) {
    Write-Host '  [X] No se pudo leer el odd actualizado' -ForegroundColor Red
    exit 1
}

$tab = [char]9
$columnsVerify = $resultVerify -split $tab
$currentHome = [decimal]$columnsVerify[0]
$currentDraw = [decimal]$columnsVerify[1]
$currentAway = [decimal]$columnsVerify[2]
$currentVersion = [int]$columnsVerify[3]
$updatedAt = $columnsVerify[4]

Write-Host '  Comparacion de odds:' -ForegroundColor Gray
Write-Host ('    Home: ' + $oldHome + ' => ' + $currentHome + ' (esperado: ' + $newHome + ')') -ForegroundColor Gray
Write-Host ('    Draw: ' + $oldDraw + ' => ' + $currentDraw + ' (esperado: ' + $newDraw + ')') -ForegroundColor Gray
Write-Host ('    Away: ' + $oldAway + ' => ' + $currentAway + ' (esperado: ' + $newAway + ')') -ForegroundColor Gray
Write-Host ('    Version: ' + $oldVersion + ' => ' + $currentVersion) -ForegroundColor Gray
Write-Host ('    Updated: ' + $updatedAt) -ForegroundColor Gray

$success = $true

# Verificar valores
if ($currentHome -eq $newHome -and $currentDraw -eq $newDraw -and $currentAway -eq $newAway) {
    Write-Host ''
    Write-Host '  [OK] Odds actualizados correctamente' -ForegroundColor Green
} else {
    Write-Host ''
    Write-Host '  [X] Odds no coinciden con los esperados' -ForegroundColor Red
    $success = $false
}

# Verificar versión
if ($currentVersion -eq ($oldVersion + 1)) {
    Write-Host ('  [OK] Version incrementada correctamente (' + $oldVersion + ' => ' + $currentVersion + ')') -ForegroundColor Green
} else {
    Write-Host ('  [X] Version no incremento correctamente (esperado: ' + ($oldVersion + 1) + ', actual: ' + $currentVersion + ')') -ForegroundColor Red
    $success = $false
}

# Resumen final
Write-Host ''
Write-Host '========================================' -ForegroundColor Cyan
if ($success) {
    Write-Host 'RESULTADO: TEST EXITOSO' -ForegroundColor Green
    Write-Host '========================================' -ForegroundColor Cyan
    Write-Host ''
    Write-Host 'Resumen:' -ForegroundColor White
    Write-Host ('  Evento: ' + $homeTeam + ' vs ' + $awayTeam) -ForegroundColor Gray
    Write-Host ('  Odds: ' + $oldHome + '/' + $oldDraw + '/' + $oldAway + ' => ' + $currentHome + '/' + $currentDraw + '/' + $currentAway) -ForegroundColor Gray
    Write-Host ('  Version: v' + $oldVersion + ' => v' + $currentVersion) -ForegroundColor Gray
    Write-Host ''
    exit 0
} else {
    Write-Host 'RESULTADO: TEST FALLIDO' -ForegroundColor Red
    Write-Host '========================================' -ForegroundColor Cyan
    Write-Host ''
    exit 1
}
