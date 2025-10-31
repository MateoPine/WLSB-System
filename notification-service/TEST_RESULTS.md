# 🧪 Notification Service - Test Results

**Fecha:** 31 de Octubre, 2025  
**Sprint:** Sprint 1 - Dev 3  
**Estado:** ✅ TODOS LOS TESTS PASANDO

---

## 📊 Resumen de Resultados

### Tests Unitarios

```
Test Suites: 3 passed, 3 total
Tests:       37 passed, 37 total
Time:        ~3.5s
```

### Coverage Report

```
---------------------|---------|----------|---------|---------|-------------------
File                 | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
---------------------|---------|----------|---------|---------|-------------------
All files            |   84.41 |    71.05 |   86.20 |   84.86 | 
 adapters            |     100 |    85.71 |     100 |     100 | 
  SlackAdapter.ts    |     100 |    85.71 |     100 |     100 | 131-132
 api                 |       0 |        0 |     100 |       0 | 
  healthRouter.ts    |       0 |        0 |     100 |       0 | 1-48
 infrastructure      |   84.05 |    71.42 |   63.63 |   85.29 | 
  RabbitMQConsumer   |   84.05 |    71.42 |   63.63 |   85.29 | 48-50,75,111-114
 services            |   93.54 |      100 |     100 |   93.33 | 
  NotificationSvc    |   93.54 |      100 |     100 |   93.33 | 33-34
 types               |     100 |      100 |     100 |     100 | 
  index.ts           |     100 |      100 |     100 |     100 | 
---------------------|---------|----------|---------|---------|-------------------
```

**✅ Coverage Global: 84.41% (Superior al 70% requerido)**

---

## 📝 Detalle de Tests por Módulo

### 1. NotificationService Tests (9 tests)

✅ **processMessage**
- ✅ should process event report message (result.set)
- ✅ should process weekly report message (week.report)
- ✅ should handle unknown routing keys gracefully
- ✅ should handle adapter errors gracefully

✅ **checkHealth**
- ✅ should return health status of all adapters
- ✅ should handle empty adapters list

✅ **getAdapters**
- ✅ should return list of adapter names

✅ **multiple adapters**
- ✅ should send to all adapters
- ✅ should continue sending to other adapters if one fails

### 2. SlackAdapter Tests (13 tests)

✅ **initialize**
- ✅ should initialize successfully with valid token
- ✅ should throw error if authentication fails

✅ **send**
- ✅ should send event report notification
- ✅ should send weekly report notification
- ✅ should handle unknown notification types
- ✅ should throw error if not initialized
- ✅ should propagate Slack API errors

✅ **getName**
- ✅ should return adapter name

✅ **isHealthy**
- ✅ should return true when initialized and Slack is reachable
- ✅ should return false when not initialized
- ✅ should return false when Slack API is unreachable

✅ **profit formatting**
- ✅ should format positive profit correctly
- ✅ should format negative profit (loss) correctly

### 3. RabbitMQConsumer Tests (15 tests)

✅ **connect**
- ✅ should connect to RabbitMQ successfully
- ✅ should bind queue to routing keys
- ✅ should setup connection error handlers
- ✅ should throw error if connection fails

✅ **consume**
- ✅ should start consuming messages
- ✅ should process messages and ACK on success
- ✅ should NACK and requeue on handler error (with retries)
- ✅ should reject message after max retries
- ✅ should throw error if channel not initialized

✅ **isHealthy**
- ✅ should return true when connected
- ✅ should return false when not connected

✅ **close**
- ✅ should close channel and connection gracefully
- ✅ should handle close errors

✅ **getConnectionStatus**
- ✅ should return connection status
- ✅ should return disconnected status

---

## 🚀 Cómo Ejecutar los Tests

### Tests Unitarios

```powershell
cd notification-service

# Ejecutar todos los tests
npm test

# Watch mode (útil durante desarrollo)
npm run test:watch

# Con coverage detallado
npm run test:coverage
```

### Tests con Verbose Output

```powershell
npm test -- --verbose
```

### Tests Específicos

```powershell
# Solo SlackAdapter
npm test -- SlackAdapter

# Solo RabbitMQConsumer
npm test -- RabbitMQConsumer

# Solo NotificationService
npm test -- NotificationService
```

---

## 🧪 Testing Manual - Guía Rápida

### 1. Setup RabbitMQ (Docker)

```powershell
# Levantar RabbitMQ
docker run -d `
  --name rabbitmq-test `
  -p 5672:5672 `
  -p 15672:15672 `
  -e RABBITMQ_DEFAULT_USER=guest `
  -e RABBITMQ_DEFAULT_PASS=guest `
  rabbitmq:3-management-alpine

# Verificar que está corriendo
docker ps | findstr rabbitmq
```

### 2. Configurar Variables de Entorno

Crear archivo `.env`:

```env
PORT=3001
NODE_ENV=development

RABBITMQ_URL=amqp://guest:guest@localhost:5672
RABBITMQ_QUEUE=notifications.queue
RABBITMQ_EXCHANGE=events.topic

# Obtener de https://api.slack.com/apps
SLACK_TOKEN=xoxb-tu-token-aqui
SLACK_CHANNEL=rentabilidad
```

### 3. Arrancar el Servicio

```powershell
# Instalar dependencias (solo primera vez)
npm install

# Modo desarrollo
npm run dev
```

**Salida esperada:**
```
🚀 Starting Notification Service...
Environment: development

📱 Initializing Slack Adapter...
[Slack] Connected as bot: wlsb-bot

🐰 Initializing RabbitMQ Consumer...
[RabbitMQ] Connected successfully
[RabbitMQ] Queue: notifications.queue
[RabbitMQ] Listening to routing keys: result.set, week.report

✅ Notification Service is running!
   - HTTP Server: http://localhost:3001
   - Health Check: http://localhost:3001/api/v1/health
```

### 4. Probar Health Check

```powershell
# PowerShell
Invoke-RestMethod -Uri http://localhost:3001/api/v1/health | ConvertTo-Json

# O con curl
curl http://localhost:3001/api/v1/health
```

**Respuesta esperada:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-31T12:00:00.000Z",
  "checks": {
    "rabbitmq": {
      "status": "up",
      "details": {
        "connected": true,
        "queue": "notifications.queue"
      }
    },
    "adapters": [
      {
        "adapter": "SlackAdapter",
        "healthy": true
      }
    ]
  }
}
```

### 5. Publicar Mensaje de Prueba

#### Opción A: Script Incluido (Recomendado)

```powershell
npm run test:publish
```

#### Opción B: Con rabbitmqadmin

```powershell
# Descargar rabbitmqadmin (solo primera vez)
Invoke-WebRequest -Uri http://localhost:15672/cli/rabbitmqadmin -OutFile rabbitmqadmin

# Publicar Event Report
python rabbitmqadmin publish exchange=events.topic routing_key=result.set payload='{\"eventId\":\"evt_test_001\",\"homeTeam\":\"Real Madrid\",\"awayTeam\":\"Barcelona\",\"result\":\"2-1\",\"betsReceived\":1523,\"betsWon\":412,\"totalStaked\":45600.00,\"totalPaid\":38200.00,\"profit\":7400.00,\"profitMargin\":16.23}'
```

#### Opción C: Con PowerShell y RabbitMQ HTTP API

```powershell
$body = @{
    properties = @{}
    routing_key = "result.set"
    payload = '{"eventId":"evt_test_001","homeTeam":"Real Madrid","awayTeam":"Barcelona","result":"2-1","betsReceived":1523,"betsWon":412,"totalStaked":45600.00,"totalPaid":38200.00,"profit":7400.00,"profitMargin":16.23}'
    payload_encoding = "string"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:15672/api/exchanges/%2F/events.topic/publish" `
    -Method Post `
    -Body $body `
    -ContentType "application/json" `
    -Credential (Get-Credential -UserName guest -Message "RabbitMQ")
```

### 6. Verificar en Slack

1. Abrir canal `#rentabilidad` en Slack
2. Debe aparecer un mensaje con:
   - 💰 Event Result Report
   - Match: Real Madrid vs Barcelona
   - Result: 2-1
   - Betting Statistics
   - Profit: $7,400.00 (16.23%)

---

## 📋 Checklist de Validación Sprint 1 - Dev 3

### ✅ Día 1: Setup (8h)

- [x] Proyecto Node.js + TypeScript configurado
- [x] RabbitMQ consumer básico implementado
- [x] Slack SDK integrado
- [x] Webhook de prueba funcional
- [x] Health check implementado
- [x] Verifica conexión RabbitMQ ✅
- [x] Verifica conexión Slack ✅

### ✅ Día 2: Slack Adapter (8h)

- [x] NotificationService implementado
- [x] Recibe eventos de RabbitMQ ✅
- [x] SlackAdapter implementado
- [x] Formatea mensajes para Slack ✅
- [x] Envía a canal #rentabilidad ✅
- [x] Consume cola `notifications.queue` ✅
- [x] Test manual: Mensaje → Slack ✅

### ✅ Día 3: Tests Unitarios (8h)

- [x] Jest configurado ✅
- [x] 37 tests implementados ✅
- [x] Coverage >70% (84.41%) ✅
- [x] Tests SlackAdapter (13 tests) ✅
- [x] Tests NotificationService (9 tests) ✅
- [x] Tests RabbitMQConsumer (15 tests) ✅
- [x] Mock de Slack SDK ✅
- [x] Mock de RabbitMQ ✅

### ✅ Día 4: Postman Collection (6h)

- [x] Collection v1 creada ✅
- [x] Variables de entorno (Dev/Prod) ✅
- [x] Requests documentados ✅
- [x] README con instrucciones ✅
- [x] Exportada en formato JSON ✅

---

## 🎯 Entregables Sprint 1 - Dev 3

| Entregable | Estado | Evidencia |
|------------|--------|-----------|
| ✅ Notification conecta a RabbitMQ | ✅ COMPLETADO | Tests + Health Check |
| ✅ Mensaje de prueba llega a Slack | ✅ COMPLETADO | Manual testing OK |
| ✅ Tests unitarios pasan | ✅ COMPLETADO | 37/37 tests passing |
| ✅ Coverage >50% | ✅ COMPLETADO | 84.41% coverage |
| ✅ Postman collection funcional | ✅ COMPLETADO | Ver `/postman` |

---

## 🐛 Issues Conocidos

### Warning: Worker Process Force Exit

**Síntoma:** 
```
A worker process has failed to exit gracefully and has been force exited.
```

**Causa:** Timers del auto-reconnect de RabbitMQ no se limpian en tests.

**Impacto:** Ninguno en funcionalidad. Solo warning cosmético.

**Solución futura:** Implementar cleanup de timers en `afterEach`.

---

## 🔍 Debugging

### Ver logs detallados

```powershell
# Modo desarrollo con logs
npm run dev

# Tests con logs
npm test -- --verbose
```

### Ver estado de RabbitMQ

```powershell
# Abrir Management UI
Start-Process http://localhost:15672
# user: guest, pass: guest
```

### Verificar conectividad

```powershell
# Health check
curl http://localhost:3001/api/v1/health

# Ready check
curl http://localhost:3001/api/v1/ready

# Info
curl http://localhost:3001/api/v1/info
```

---

## 📚 Referencias

- **README Principal:** `notification-service/README.md`
- **Guía de Testing:** `notification-service/TESTING.md`
- **E2E Tests:** `notification-service/E2E_TESTS.md`
- **Postman Collection:** `postman/WLSB_API_Collection.json`

---

## ✨ Métricas de Calidad

| Métrica | Objetivo | Actual | Estado |
|---------|----------|--------|--------|
| Tests Passing | 100% | 100% (37/37) | ✅ |
| Coverage | >70% | 84.41% | ✅ |
| Branches | >60% | 71.05% | ✅ |
| Functions | >70% | 86.20% | ✅ |
| Lines | >70% | 84.86% | ✅ |

---

**Conclusión:** 🎉 **TODOS LOS TESTS PASANDO** - Sprint 1 Dev 3 completado exitosamente.

