# ====================================
# test-lso-integration.ps1
# Script de testing para LSO Integration
# ====================================

Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "  LSO Integration Test Suite" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host ""

$ErrorActionPreference = "Continue"

# ====================================
# 1. Verificar Docker Compose está up
# ====================================
Write-Host "1️⃣  Verificando servicios Docker..." -ForegroundColor Yellow

$services = @("lso-generator", "lso-adapter", "lso-worker", "wlsb-redis", "wlsb-rabbitmq", "wlsb-mysql")
$allUp = $true

foreach ($service in $services) {
    $status = docker ps --filter "name=$service" --format "{{.Status}}" 2>$null
    if ($status -match "Up") {
        Write-Host "   ✅ $service" -ForegroundColor Green
    } else {
        Write-Host "   ❌ $service (no está corriendo)" -ForegroundColor Red
        $allUp = $false
    }
}

if (-not $allUp) {
    Write-Host ""
    Write-Host "❌ Algunos servicios no están corriendo." -ForegroundColor Red
    Write-Host "   Ejecuta: docker-compose up -d" -ForegroundColor Yellow
    exit 1
}

Write-Host ""

# ====================================
# 2. Health Checks
# ====================================
Write-Host "2️⃣  Verificando health endpoints..." -ForegroundColor Yellow

$healthEndpoints = @{
    "LSO Adapter" = "http://localhost:3003/health"
}

foreach ($service in $healthEndpoints.Keys) {
    try {
        $response = Invoke-RestMethod -Uri $healthEndpoints[$service] -Method Get -TimeoutSec 5 -ErrorAction Stop
        if ($response.status -eq "healthy") {
            Write-Host "   ✅ $service" -ForegroundColor Green
        } else {
            Write-Host "   ⚠️  $service (status: $($response.status))" -ForegroundColor Yellow
        }
    } catch {
        Write-Host "   ❌ $service (no responde)" -ForegroundColor Red
    }
}

Write-Host ""

# ====================================
# 3. Generar Fixtures
# ====================================
Write-Host "3️⃣  Generando fixtures con LSO Generator..." -ForegroundColor Yellow

docker exec lso-generator npm run generate 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "   ✅ Fixtures generados" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Error generando fixtures (verificar GEMINI_API_KEY)" -ForegroundColor Yellow
}

Write-Host ""

# ====================================
# 4. Obtener último fixture generado
# ====================================
Write-Host "4️⃣  Buscando último fixture generado..." -ForegroundColor Yellow

$latestFixture = docker exec lso-generator sh -c "ls -t /app/generated/*.json 2>/dev/null | head -1" 2>$null
if ($latestFixture) {
    $fixtureName = Split-Path $latestFixture -Leaf
    Write-Host "   📄 Archivo: $fixtureName" -ForegroundColor Cyan
    
    # Copiar al adapter
    Write-Host "   📋 Copiando a lso-adapter..." -ForegroundColor Cyan
    docker cp "lso-generator:$latestFixture" "lso-adapter:/app/generated/$fixtureName" 2>$null
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "   ✅ Archivo copiado" -ForegroundColor Green
    } else {
        Write-Host "   ❌ Error copiando archivo" -ForegroundColor Red
    }
} else {
    Write-Host "   ⚠️  No se encontraron fixtures" -ForegroundColor Yellow
}

Write-Host ""

# ====================================
# 5. Procesar y publicar a RabbitMQ
# ====================================
Write-Host "5️⃣  Procesando fixtures y publicando a RabbitMQ..." -ForegroundColor Yellow

docker exec lso-adapter npm run publish-to-queue 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "   ✅ Mensaje publicado a lso.incoming.queue" -ForegroundColor Green
} else {
    Write-Host "   ❌ Error publicando mensaje" -ForegroundColor Red
}

Write-Host ""
Start-Sleep -Seconds 2

# ====================================
# 6. Verificar mensajes en RabbitMQ
# ====================================
Write-Host "6️⃣  Verificando cola RabbitMQ..." -ForegroundColor Yellow

$queueInfo = docker exec wlsb-rabbitmq rabbitmqctl list_queues name messages 2>$null | Select-String "lso.incoming.queue"
if ($queueInfo) {
    Write-Host "   📊 $queueInfo" -ForegroundColor Cyan
} else {
    Write-Host "   ⚠️  No se pudo obtener info de la cola" -ForegroundColor Yellow
}

Write-Host ""

# ====================================
# 7. Ver logs del worker (últimas líneas)
# ====================================
Write-Host "7️⃣  Logs del LSO Worker (últimas 20 líneas)..." -ForegroundColor Yellow
Write-Host "   " -NoNewline

docker logs --tail=20 lso-worker 2>$null

Write-Host ""

# ====================================
# 8. Verificar eventos en MySQL
# ====================================
Write-Host "8️⃣  Verificando eventos en MySQL..." -ForegroundColor Yellow

$eventCount = docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -se "SELECT COUNT(*) FROM events;" 2>$null
if ($eventCount) {
    Write-Host "   📊 Total eventos: $eventCount" -ForegroundColor Cyan
    
    if ([int]$eventCount -gt 0) {
        Write-Host "   📋 Últimos 3 eventos:" -ForegroundColor Cyan
        docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -e "SELECT id, external_id, home_team, away_team, status FROM events ORDER BY created_at DESC LIMIT 3;" 2>$null
    }
} else {
    Write-Host "   ⚠️  No se pudo consultar MySQL" -ForegroundColor Yellow
}

Write-Host ""

# ====================================
# 9. Verificar odds en MySQL
# ====================================
Write-Host "9️⃣  Verificando odds en MySQL..." -ForegroundColor Yellow

$oddsCount = docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -se "SELECT COUNT(*) FROM odds;" 2>$null
if ($oddsCount) {
    Write-Host "   📊 Total odds: $oddsCount" -ForegroundColor Cyan
    
    if ([int]$oddsCount -gt 0) {
        Write-Host "   📋 Últimos 3 odds:" -ForegroundColor Cyan
        docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -e "SELECT e.home_team, e.away_team, o.home, o.draw, o.away, o.version FROM odds o JOIN events e ON o.event_id = e.id ORDER BY o.updated_at DESC LIMIT 3;" 2>$null
    }
} else {
    Write-Host "   ⚠️  No se pudo consultar MySQL" -ForegroundColor Yellow
}

Write-Host ""

# ====================================
# 10. Verificar JTIs en Redis (anti-replay)
# ====================================
Write-Host "🔟 Verificando JTIs en Redis (anti-replay)..." -ForegroundColor Yellow

$jtiCount = docker exec wlsb-redis redis-cli --scan --pattern "jti:lso-adapter:*" 2>$null | Measure-Object | Select-Object -ExpandProperty Count
Write-Host "   🔒 JTIs procesados: $jtiCount" -ForegroundColor Cyan

Write-Host ""

# ====================================
# 11. Verificar outbox
# ====================================
Write-Host "1️⃣1️⃣  Verificando outbox..." -ForegroundColor Yellow

$outboxPending = docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -se "SELECT COUNT(*) FROM outbox WHERE published_at IS NULL;" 2>$null
$outboxTotal = docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core -se "SELECT COUNT(*) FROM outbox;" 2>$null

if ($outboxTotal) {
    Write-Host "   📊 Total outbox: $outboxTotal" -ForegroundColor Cyan
    Write-Host "   📦 Pendientes: $outboxPending" -ForegroundColor Cyan
}

Write-Host ""

# ====================================
# Resumen
# ====================================
Write-Host "=====================================" -ForegroundColor Green
Write-Host "  ✅ Testing Completado" -ForegroundColor Green
Write-Host "=====================================" -ForegroundColor Green
Write-Host ""
Write-Host "📊 Resumen:" -ForegroundColor Cyan
Write-Host "   - Eventos en MySQL: $eventCount" -ForegroundColor White
Write-Host "   - Odds en MySQL: $oddsCount" -ForegroundColor White
Write-Host "   - JTIs anti-replay: $jtiCount" -ForegroundColor White
Write-Host "   - Outbox total: $outboxTotal" -ForegroundColor White
Write-Host ""
Write-Host "💡 Comandos útiles:" -ForegroundColor Yellow
Write-Host "   docker logs -f lso-worker          # Ver logs en tiempo real" -ForegroundColor Gray
Write-Host "   docker-compose ps                  # Estado de servicios" -ForegroundColor Gray
Write-Host "   docker exec lso-adapter npm run publish-to-queue  # Publicar mensaje" -ForegroundColor Gray
Write-Host ""
