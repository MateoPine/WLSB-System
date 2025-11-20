# Test Failover - Web API Réplicas
# Sprint 4 Día 16: Prueba de alta disponibilidad con 2 réplicas
# Este script verifica que el load balancer mantenga el servicio
# cuando una réplica falla

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "TEST FAILOVER - WEB API RÉPLICAS" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Función para hacer una petición
function Test-Request {
    param (
        [string]$Url = "http://localhost/health",
        [int]$TimeoutSec = 5
    )
    
    try {
        $response = Invoke-WebRequest -Uri $Url -TimeoutSec $TimeoutSec -UseBasicParsing
        return @{
            Success = $true
            StatusCode = $response.StatusCode
            Content = $response.Content
        }
    }
    catch {
        return @{
            Success = $false
            Error = $_.Exception.Message
        }
    }
}

# Función para verificar estado de un contenedor
function Get-ContainerStatus {
    param ([string]$ContainerName)
    
    $status = docker ps --filter "name=$ContainerName" --format "{{.Status}}"
    return $status
}

Write-Host "[1] Verificando estado inicial de las réplicas..." -ForegroundColor Yellow

$replica1Status = Get-ContainerStatus "wlsb-web-api-1"
$replica2Status = Get-ContainerStatus "wlsb-web-api-2"

Write-Host "  - Web API Réplica 1: $replica1Status" -ForegroundColor $(if ($replica1Status -match "healthy") { "Green" } else { "Red" })
Write-Host "  - Web API Réplica 2: $replica2Status" -ForegroundColor $(if ($replica2Status -match "healthy") { "Green" } else { "Red" })

if (!$replica1Status -or !$replica2Status) {
    Write-Host "`n[ERROR] Las réplicas no están corriendo. Ejecuta primero: docker-compose up -d" -ForegroundColor Red
    exit 1
}

Write-Host "`n[2] Probando conectividad inicial a través de Nginx..." -ForegroundColor Yellow

$initialTest = Test-Request "http://localhost/health"
if ($initialTest.Success) {
    Write-Host "  ✓ Nginx responde correctamente (Status: $($initialTest.StatusCode))" -ForegroundColor Green
} else {
    Write-Host "  ✗ Error: $($initialTest.Error)" -ForegroundColor Red
    exit 1
}

Write-Host "`n[3] Haciendo 10 peticiones para verificar load balancing..." -ForegroundColor Yellow

$successCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $successCount++
        Write-Host "  Petición $i : ✓ OK" -ForegroundColor Green
    } else {
        Write-Host "  Petición $i : ✗ FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$successPercent = [math]::Round($successCount/10*100, 2)
Write-Host "  Tasa de éxito: $successCount/10 ($successPercent%)" -ForegroundColor Cyan

Write-Host "`n[4] SIMULACIÓN DE FALLO: Deteniendo Web API Réplica 1..." -ForegroundColor Yellow
docker stop wlsb-web-api-1 | Out-Null

Write-Host "  ⚠ Web API Réplica 1 detenida" -ForegroundColor Yellow
Start-Sleep -Seconds 2

Write-Host "`n[5] Haciendo 10 peticiones con una réplica caída..." -ForegroundColor Yellow

$failoverSuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $failoverSuccessCount++
        Write-Host "  Petición $i : ✓ OK (enrutado a réplica 2)" -ForegroundColor Green
    } else {
        Write-Host "  Petición $i : ✗ FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$failoverPercent = [math]::Round($failoverSuccessCount/10*100, 2)
Write-Host "  Tasa de éxito durante failover: $failoverSuccessCount/10 ($failoverPercent%)" -ForegroundColor Cyan

if ($failoverSuccessCount -ge 9) {
    Write-Host "`n  ✓ FAILOVER EXITOSO: El servicio se mantiene disponible" -ForegroundColor Green
} else {
    Write-Host "`n  ✗ FAILOVER FALLIDO: Algunas peticiones fallaron" -ForegroundColor Red
}

Write-Host "`n[6] Restaurando Web API Réplica 1..." -ForegroundColor Yellow
docker start wlsb-web-api-1 | Out-Null
Write-Host "  Esperando que la réplica 1 esté saludable..." -ForegroundColor Yellow

# Esperar hasta 30 segundos a que la réplica esté healthy
$maxWait = 30
$waited = 0
$healthy = $false

while ($waited -lt $maxWait) {
    Start-Sleep -Seconds 2
    $waited += 2
    
    $status = Get-ContainerStatus "wlsb-web-api-1"
    if ($status -match "healthy") {
        $healthy = $true
        Write-Host "  ✓ Web API Réplica 1 restaurada y saludable ($waited segundos)" -ForegroundColor Green
        break
    }
    
    Write-Host "  ... esperando ($waited/$maxWait segundos)" -ForegroundColor Gray
}

if (!$healthy) {
    Write-Host "  ⚠ La réplica 1 no alcanzó estado saludable en $maxWait segundos" -ForegroundColor Yellow
}

Write-Host "`n[7] Verificando que ambas réplicas están recibiendo tráfico..." -ForegroundColor Yellow

Start-Sleep -Seconds 2

$recoverySuccessCount = 0
for ($i = 1; $i -le 10; $i++) {
    $result = Test-Request "http://localhost/health"
    if ($result.Success) {
        $recoverySuccessCount++
        Write-Host "  Petición $i : ✓ OK" -ForegroundColor Green
    } else {
        Write-Host "  Petición $i : ✗ FAIL" -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 200
}

$recoveryPercent = [math]::Round($recoverySuccessCount/10*100, 2)
Write-Host "  Tasa de éxito post-recuperación: $recoverySuccessCount/10 ($recoveryPercent%)" -ForegroundColor Cyan

# Resumen final
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "RESUMEN DEL TEST" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`nResultados:" -ForegroundColor White
Write-Host "  - Test inicial (2 réplicas):     $successCount/10 OK" -ForegroundColor $(if ($successCount -ge 9) { "Green" } else { "Red" })
Write-Host "  - Test failover (1 réplica):     $failoverSuccessCount/10 OK" -ForegroundColor $(if ($failoverSuccessCount -ge 9) { "Green" } else { "Red" })
Write-Host "  - Test recuperación (2 réplicas): $recoverySuccessCount/10 OK" -ForegroundColor $(if ($recoverySuccessCount -ge 9) { "Green" } else { "Red" })

$allPassed = ($successCount -ge 9) -and ($failoverSuccessCount -ge 9) -and ($recoverySuccessCount -ge 9)

if ($allPassed) {
    Write-Host "`n✓ RESULTADO: TODAS LAS PRUEBAS PASARON" -ForegroundColor Green
    Write-Host "  El sistema mantiene alta disponibilidad con failover automático" -ForegroundColor Green
} else {
    Write-Host "`n✗ RESULTADO: ALGUNAS PRUEBAS FALLARON" -ForegroundColor Red
    Write-Host "  Revisa la configuración de Nginx y las health checks" -ForegroundColor Red
}

Write-Host "`nPara ver logs detallados:" -ForegroundColor Yellow
Write-Host "  docker logs wlsb-nginx" -ForegroundColor Gray
Write-Host "  docker logs wlsb-web-api-1" -ForegroundColor Gray
Write-Host "  docker logs wlsb-web-api-2`n" -ForegroundColor Gray
