# Script para ejecutar tests de LoadWallet
# Día 6: Tests LoadWallet - 8h

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   Tests LoadWallet - Día 6             ║" -ForegroundColor Cyan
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

# 2. Verificar dependencias
Write-Host ""
Write-Host "2. Verificando dependencias..." -ForegroundColor Yellow
if (Test-Path "node_modules") {
    Write-Host "   ✅ node_modules existe" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Instalando dependencias..." -ForegroundColor Yellow
    npm install
}

# 3. Compilar TypeScript
Write-Host ""
Write-Host "3. Compilando TypeScript..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -eq 0) {
    Write-Host "   ✅ Compilación exitosa" -ForegroundColor Green
} else {
    Write-Host "   ⚠️  Advertencia: Compilación con errores" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# Menú de opciones
Write-Host "Selecciona qué tests ejecutar:" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Todos los tests de LoadWallet" -ForegroundColor White
Write-Host "2. Solo tests E2E (flujo completo)" -ForegroundColor White
Write-Host "3. Solo tests de Payment Adapter Mock" -ForegroundColor White
Write-Host "4. Todos los tests con cobertura" -ForegroundColor White
Write-Host "5. Modo watch (desarrollo)" -ForegroundColor White
Write-Host "6. Tests específicos (interactivo)" -ForegroundColor White
Write-Host ""

$choice = Read-Host "Opción (1-6)"

Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

switch ($choice) {
    "1" {
        Write-Host "🧪 Ejecutando todos los tests de LoadWallet..." -ForegroundColor Cyan
        npm test -- tests/services/loadWallet.test.ts
    }
    "2" {
        Write-Host "🧪 Ejecutando tests E2E..." -ForegroundColor Cyan
        npm test -- tests/services/loadWallet.test.ts -t "E2E Flow"
    }
    "3" {
        Write-Host "🧪 Ejecutando tests de Payment Adapter Mock..." -ForegroundColor Cyan
        npm test -- tests/services/paymentAdapter.mock.test.ts
    }
    "4" {
        Write-Host "🧪 Ejecutando tests con cobertura..." -ForegroundColor Cyan
        npm test -- --coverage tests/services/loadWallet.test.ts tests/services/paymentAdapter.mock.test.ts
        Write-Host ""
        Write-Host "📊 Reporte de cobertura generado en: coverage/index.html" -ForegroundColor Green
    }
    "5" {
        Write-Host "🧪 Iniciando modo watch..." -ForegroundColor Cyan
        npm run test:watch
    }
    "6" {
        Write-Host "🧪 Tests disponibles:" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Escribe el nombre del test (o parte de él):" -ForegroundColor Yellow
        Write-Host "Ejemplos:" -ForegroundColor Gray
        Write-Host "  - 'should successfully load wallet'" -ForegroundColor Gray
        Write-Host "  - 'Payment declined'" -ForegroundColor Gray
        Write-Host "  - 'Idempotency'" -ForegroundColor Gray
        Write-Host ""
        $testName = Read-Host "Nombre del test"
        npm test -- tests/services/loadWallet.test.ts -t "$testName"
    }
    default {
        Write-Host "❌ Opción inválida" -ForegroundColor Red
        exit 1
    }
}

# Resumen final
Write-Host ""
Write-Host "════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Tests completados exitosamente!" -ForegroundColor Green
    Write-Host ""
    Write-Host "📊 Resumen:" -ForegroundColor Cyan
    Write-Host "   - LoadWallet E2E: 5 tests" -ForegroundColor White
    Write-Host "   - Payment Declined: 7 tests" -ForegroundColor White
    Write-Host "   - Idempotency: 3 tests" -ForegroundColor White
    Write-Host "   - Payment Adapter: 27 tests" -ForegroundColor White
    Write-Host "   - Edge Cases: 10 tests" -ForegroundColor White
    Write-Host ""
    Write-Host "📝 Documentación: tests/services/README-LOADWALLET-TESTS.md" -ForegroundColor Cyan
} else {
    Write-Host "❌ Algunos tests fallaron" -ForegroundColor Red
    Write-Host ""
    Write-Host "💡 Solución:" -ForegroundColor Yellow
    Write-Host "   1. Verificar que MySQL esté corriendo" -ForegroundColor White
    Write-Host "   2. Verificar variables de entorno (.env)" -ForegroundColor White
    Write-Host "   3. Revisar logs de error arriba" -ForegroundColor White
    Write-Host ""
    Write-Host "🔧 Comandos útiles:" -ForegroundColor Yellow
    Write-Host "   docker-compose logs mysql" -ForegroundColor Gray
    Write-Host "   docker-compose restart mysql" -ForegroundColor Gray
    Write-Host "   npm run build" -ForegroundColor Gray
}

Write-Host ""
