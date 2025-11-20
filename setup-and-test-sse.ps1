#!/usr/bin/env pwsh

<#
.SYNOPSIS
    Setup completo para ejecutar test E2E de SSE + RabbitMQ

.DESCRIPTION
    Este script automatiza la configuración necesaria para ejecutar el test E2E:
    1. Genera token JWT válido con issuer correcto
    2. Crea sesión en Redis
    3. Ejecuta test E2E
    
.EXAMPLE
    .\setup-and-test-sse.ps1
#>

Write-Host "`n=== SETUP E2E: SSE + RABBITMQ ===" -ForegroundColor Cyan
Write-Host "Configurando entorno de prueba...`n" -ForegroundColor Cyan

# Verificar que estamos en el directorio raíz
if (-not (Test-Path ".\wlsb-web-api\web-api")) {
    Write-Host "ERROR: Ejecutar desde el directorio raíz del proyecto" -ForegroundColor Red
    exit 1
}

# Paso 1: Generar token JWT con issuer correcto
Write-Host "[1] Generando token JWT..." -ForegroundColor Yellow
Push-Location wlsb-web-api\web-api

$generateToken = @"
const jwt = require('jsonwebtoken');
const fs = require('fs');

const JWT_SECRET = 'dev-jwt-secret-wlsb-2024-change-in-production-32chars';
const payload = {
  userId: 'test-123',
  email: 'test@sse.com',
  role: 'bettor'
};

const token = jwt.sign(payload, JWT_SECRET, {
  expiresIn: '24h',
  issuer: 'wlsb-web-api'
});

fs.writeFileSync('../../token.txt', token, 'utf8');
console.log('Token generado exitosamente');
"@

$generateToken | node
if ($LASTEXITCODE -ne 0) {
    Write-Host "    ERROR al generar token" -ForegroundColor Red
    Pop-Location
    exit 1
}
Write-Host "    Token generado y guardado en token.txt" -ForegroundColor Green

Pop-Location

# Paso 2: Crear sesión en Redis
Write-Host "[2] Creando sesión en Redis..." -ForegroundColor Yellow
$redisResult = docker exec wlsb-redis redis-cli SET "session:test-123" '{"userId":"test-123","email":"test@sse.com","role":"bettor"}' EX 86400 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "    ERROR al crear sesión en Redis" -ForegroundColor Red
    Write-Host "    Resultado: $redisResult" -ForegroundColor Gray
    exit 1
}
Write-Host "    Sesión creada en Redis (TTL: 24h)" -ForegroundColor Green

# Paso 3: Verificar que Web API está activo
Write-Host "[3] Verificando servicios..." -ForegroundColor Yellow

$webApiHealth = Invoke-RestMethod -Uri "http://localhost:3000/health" -ErrorAction SilentlyContinue
if ($webApiHealth.status -ne "ok") {
    Write-Host "    WARNING: Web API no está healthy" -ForegroundColor Yellow
} else {
    Write-Host "    Web API: Healthy" -ForegroundColor Green
}

# Verificar RabbitMQ
$rabbitMQHealth = docker exec wlsb-rabbitmq rabbitmq-diagnostics ping -q 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "    RabbitMQ: Healthy" -ForegroundColor Green
} else {
    Write-Host "    WARNING: RabbitMQ no responde" -ForegroundColor Yellow
}

# Paso 4: Ejecutar test E2E
Write-Host "`n[4] Ejecutando test E2E..." -ForegroundColor Yellow
Write-Host "" -ForegroundColor Cyan

.\test-e2e-curl.ps1

# Resultado
if ($LASTEXITCODE -eq 0) {
    Write-Host "`n=== SETUP Y TEST COMPLETADOS EXITOSAMENTE ===" -ForegroundColor Green
    exit 0
} else {
    Write-Host "`n=== TEST FALLO ===" -ForegroundColor Red
    Write-Host "Revisar logs de Web API:" -ForegroundColor Yellow
    Write-Host "  docker logs wlsb-web-api-oauth --tail 20" -ForegroundColor Gray
    exit 1
}
