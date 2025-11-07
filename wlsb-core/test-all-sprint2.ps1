# Script para ejecutar TODOS los tests (Día 6 + Día 7)
# Verifica que ambos días estén funcionando correctamente

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   Tests Sprint 2 - Día 6 + Día 7      ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Verificar que estamos en el directorio correcto
if (-not (Test-Path "package.json")) {
    Write-Host "❌ Error: Ejecuta este script desde wlsb-core/" -ForegroundColor Red
    exit 1
}

Write-Host "📋 Checklist Pre-Tests:" -ForegroundColor Yellow
Write-Host ""

# 1. Verificar MySQL
Write-Host "1. Verificando MySQL..." -ForegroundColor Yellow
$mysqlStatus = docker ps --filter "name=wlsb-mysql" --filter "status=running" --format "{{.Names}}"
if ($mysqlStatus -like "*mysql*") {
    Write-Host "   ✅ MySQL está corriendo" -ForegroundColor Green
} else {
    Write-Host "   ❌ MySQL no está corriendo" -ForegroundColor Red
    Write-Host "   Iniciando MySQL..." -ForegroundColor Yellow
    docker-compose up -d mysql
    Start-Sleep -Seconds 10
}

# 2. Verificar Redis
Write-Host ""
Write-Host "2. Verificando Redis..." -ForegroundColor Yellow
$redisStatus = docker ps --filter "name=wlsb-redis" --filter "status=running" --format "{{.Names}}"
if ($redisStatus -like "*redis*") {
    Write-Host "   ✅ Redis está corriendo" -ForegroundColor Green
} else {
    Write-Host "   ❌ Redis no está corriendo" -ForegroundColor Red
    Write-Host "   Iniciando Redis..." -ForegroundColor Yellow
    docker-compose up -d redis
    Start-Sleep -Seconds 5
}

# 3. Verificar dependencias
Write-Host ""
Write-Host "3. Verificando dependencias..." -ForegroundColor Yellow
if (Test-Path "node_modules") {
    Write-Host "   ✅ node_modules existe" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Instalando dependencias..." -ForegroundColor Yellow
    npm install
}

# 4. Compilar TypeScript
Write-Host ""
Write-Host "4. Compilando TypeScript..." -ForegroundColor Yellow
npm run build 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "   ✅ Compilación exitosa" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Advertencia: Compilación con errores (continuando...)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# Menú de opciones
Write-Host "Selecciona qué tests ejecutar:" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. 🧪 Todos los tests (Día 6 + Día 7)" -ForegroundColor White
Write-Host "2. 💰 Solo Día 6: LoadWallet tests" -ForegroundColor White
Write-Host "3. 🎲 Solo Día 7: LSO Flow tests" -ForegroundColor White
Write-Host "4. 📊 Todos con cobertura de código" -ForegroundColor White
Write-Host "5. 🔄 Modo watch (auto-reload)" -ForegroundColor White
Write-Host "6. 🎯 Tests específicos por nombre" -ForegroundColor White
Write-Host "7. ⚡ Quick smoke test (solo críticos)" -ForegroundColor White
Write-Host ""

$choice = Read-Host "Opción (1-7)"

Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

$startTime = Get-Date

switch ($choice) {
    "1" {
        Write-Host "🧪 Ejecutando TODOS los tests (Día 6 + Día 7)..." -ForegroundColor Cyan
        Write-Host ""
        
        Write-Host "📦 Día 6: LoadWallet Tests" -ForegroundColor Yellow
        npm test -- tests/services/loadWallet.test.ts tests/services/paymentAdapter.mock.test.ts
        $day6Status = $LASTEXITCODE
        
        Write-Host ""
        Write-Host "📦 Día 7: LSO Flow Tests" -ForegroundColor Yellow
        npm test -- tests/integration/lsoFlow.test.ts
        $day7Status = $LASTEXITCODE
        
        if ($day6Status -eq 0 -and $day7Status -eq 0) {
            Write-Host ""
            Write-Host "✅ TODOS LOS TESTS PASARON!" -ForegroundColor Green
        } else {
            Write-Host ""
            Write-Host "❌ Algunos tests fallaron" -ForegroundColor Red
        }
    }
    "2" {
        Write-Host "🧪 Ejecutando Día 6: LoadWallet Tests..." -ForegroundColor Cyan
        npm test -- tests/services/loadWallet.test.ts tests/services/paymentAdapter.mock.test.ts
    }
    "3" {
        Write-Host "🧪 Ejecutando Día 7: LSO Flow Tests..." -ForegroundColor Cyan
        npm test -- tests/integration/lsoFlow.test.ts
    }
    "4" {
        Write-Host "🧪 Ejecutando todos los tests con cobertura..." -ForegroundColor Cyan
        npm test -- --coverage tests/services/loadWallet.test.ts tests/services/paymentAdapter.mock.test.ts tests/integration/lsoFlow.test.ts
        Write-Host ""
        Write-Host "📊 Reporte de cobertura: coverage/index.html" -ForegroundColor Green
    }
    "5" {
        Write-Host "🧪 Iniciando modo watch..." -ForegroundColor Cyan
        npm run test:watch
    }
    "6" {
        Write-Host "🧪 Tests disponibles:" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Día 6:" -ForegroundColor Yellow
        Write-Host "  - 'E2E Flow'" -ForegroundColor Gray
        Write-Host "  - 'Payment declined'" -ForegroundColor Gray
        Write-Host "  - 'Idempotency'" -ForegroundColor Gray
        Write-Host ""
        Write-Host "Día 7:" -ForegroundColor Yellow
        Write-Host "  - 'LSO publica evento'" -ForegroundColor Gray
        Write-Host "  - 'LSO publica odds'" -ForegroundColor Gray
        Write-Host "  - 'JWS inválido'" -ForegroundColor Gray
        Write-Host "  - 'Replay attack'" -ForegroundColor Gray
        Write-Host ""
        $testName = Read-Host "Nombre del test"
        npm test -- -t "$testName"
    }
    "7" {
        Write-Host "🧪 Ejecutando smoke tests..." -ForegroundColor Cyan
        Write-Host ""
        
        # Test crítico de cada día
        Write-Host "Testing LoadWallet E2E..." -ForegroundColor Yellow
        npm test -- loadWallet.test.ts -t "should successfully load wallet"
        
        Write-Host ""
        Write-Host "Testing LSO Flow..." -ForegroundColor Yellow
        npm test -- lsoFlow.test.ts -t "should handle complete LSO message"
    }
    default {
        Write-Host "❌ Opción inválida" -ForegroundColor Red
        exit 1
    }
}

$endTime = Get-Date
$duration = $endTime - $startTime

# Resumen final
Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Tests completados exitosamente!" -ForegroundColor Green
    Write-Host ""
    Write-Host "📊 Resumen General:" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "   Día 6: LoadWallet Tests" -ForegroundColor White
    Write-Host "   ├─ LoadWallet Service: 27 tests" -ForegroundColor Gray
    Write-Host "   └─ Payment Adapter Mock: 27 tests" -ForegroundColor Gray
    Write-Host "   Total Día 6: 54 tests" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "   Día 7: LSO Flow Tests" -ForegroundColor White
    Write-Host "   ├─ Eventos → MySQL: 4 tests" -ForegroundColor Gray
    Write-Host "   ├─ Odds → Redis: 5 tests" -ForegroundColor Gray
    Write-Host "   ├─ JWS Verification: 6 tests" -ForegroundColor Gray
    Write-Host "   ├─ Anti-Replay: 6 tests" -ForegroundColor Gray
    Write-Host "   └─ Integration: 1 test" -ForegroundColor Gray
    Write-Host "   Total Día 7: 22 tests" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "   🎯 TOTAL: 76 tests" -ForegroundColor Green
    Write-Host ""
    Write-Host "⏱️  Duración: $($duration.TotalSeconds.ToString('0.00'))s" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "📝 Documentación:" -ForegroundColor Cyan
    Write-Host "   - tests/services/README-LOADWALLET-TESTS.md" -ForegroundColor Gray
    Write-Host "   - tests/integration/README-LSO-FLOW-TESTS.md" -ForegroundColor Gray
} else {
    Write-Host "❌ Algunos tests fallaron" -ForegroundColor Red
    Write-Host ""
    Write-Host "💡 Solución:" -ForegroundColor Yellow
    Write-Host "   1. Verificar que MySQL y Redis estén corriendo:" -ForegroundColor White
    Write-Host "      docker-compose ps" -ForegroundColor Gray
    Write-Host ""
    Write-Host "   2. Ver logs de MySQL:" -ForegroundColor White
    Write-Host "      docker-compose logs mysql" -ForegroundColor Gray
    Write-Host ""
    Write-Host "   3. Ver logs de Redis:" -ForegroundColor White
    Write-Host "      docker-compose logs redis" -ForegroundColor Gray
    Write-Host ""
    Write-Host "   4. Limpiar Redis:" -ForegroundColor White
    Write-Host "      docker exec -it wlsb-redis redis-cli FLUSHALL" -ForegroundColor Gray
    Write-Host ""
    Write-Host "   5. Reiniciar servicios:" -ForegroundColor White
    Write-Host "      docker-compose restart mysql redis" -ForegroundColor Gray
}

Write-Host ""

# Verificar estado de servicios al final
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "Estado de Servicios:" -ForegroundColor Cyan
Write-Host ""

$mysqlCheck = docker exec wlsb-mysql mysqladmin -uwlsb_user -pwlsb_secret ping 2>$null
if ($mysqlCheck -like "*alive*") {
    Write-Host "   MySQL:  ✅ OK" -ForegroundColor Green
} else {
    Write-Host "   MySQL:  ❌ Error" -ForegroundColor Red
}

$redisCheck = docker exec wlsb-redis redis-cli ping 2>$null
if ($redisCheck -eq "PONG") {
    Write-Host "   Redis:  ✅ OK" -ForegroundColor Green
} else {
    Write-Host "   Redis:  ❌ Error" -ForegroundColor Red
}

Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""
