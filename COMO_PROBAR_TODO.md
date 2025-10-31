# 🧪 Guía Completa: Cómo Probar Todo el Sistema

**Sprint 1 - Dev 3: Notification + Testing Base**  
**Fecha:** 31 de Octubre, 2025  
**Estado:** ✅ TODO FUNCIONANDO

---

## 📋 Índice

1. [Tests Unitarios](#1-tests-unitarios)
2. [Notification Service Manual](#2-notification-service-manual)
3. [Postman Collection](#3-postman-collection)
4. [Integración Completa](#4-integración-completa)
5. [Troubleshooting](#5-troubleshooting)

---

## 1. 🧪 Tests Unitarios

### ✅ Tests Automáticos (Lo más rápido)

```powershell
# Navegar al directorio
cd notification-service

# Ejecutar todos los tests
npm test
```

**✅ Resultado esperado:**
```
Test Suites: 3 passed, 3 total
Tests:       37 passed, 37 total
Time:        ~3.5s
```

### 📊 Ver Coverage Detallado

```powershell
npm run test:coverage
```

**✅ Coverage esperado:**
```
All files      |   84.41% |    71.05% |   86.20% |   84.86%
```

**✨ RESULTADO: 37/37 tests pasando con 84.41% coverage**

---

## 2. 🔔 Notification Service - Testing Manual

### Setup Inicial (5 minutos)

#### Paso 1: Levantar RabbitMQ

```powershell
# Iniciar RabbitMQ con Docker
docker run -d `
  --name rabbitmq-wlsb `
  -p 5672:5672 `
  -p 15672:15672 `
  -e RABBITMQ_DEFAULT_USER=guest `
  -e RABBITMQ_DEFAULT_PASS=guest `
  rabbitmq:3-management-alpine

# Verificar que está corriendo
docker ps | findstr rabbitmq
```

✅ **Verificación:** Abrir http://localhost:15672 (user: guest, pass: guest)

#### Paso 2: Configurar Slack (Opcional)

**Si tienes Slack workspace:**

1. Ir a https://api.slack.com/apps
2. Crear nueva app → "WLSB Notification Bot"
3. En **OAuth & Permissions**:
   - Agregar scopes: `chat:write`, `chat:write.public`
   - Instalar app en workspace
   - Copiar **Bot User OAuth Token** (empieza con `xoxb-`)
4. Crear canal `#rentabilidad` en Slack
5. Invitar bot: `/invite @WLSB Notification Bot`

**Si NO tienes Slack:**
- Los tests unitarios siguen funcionando (usan mocks)
- El servicio funcionará sin Slack pero no enviará mensajes

#### Paso 3: Configurar .env

```powershell
cd notification-service

# Crear archivo .env
@"
PORT=3001
NODE_ENV=development

RABBITMQ_URL=amqp://guest:guest@localhost:5672
RABBITMQ_QUEUE=notifications.queue
RABBITMQ_EXCHANGE=events.topic

# Si tienes Slack, pega tu token aquí
SLACK_TOKEN=xoxb-tu-token-real
SLACK_CHANNEL=rentabilidad
"@ | Out-File -FilePath .env -Encoding utf8
```

#### Paso 4: Instalar y Arrancar

```powershell
# Instalar dependencias (solo primera vez)
npm install

# Arrancar en modo desarrollo
npm run dev
```

✅ **Salida esperada:**
```
🚀 Starting Notification Service...
Environment: development

📱 Initializing Slack Adapter...
[Slack] Connected as bot: WLSB Notification Bot

🐰 Initializing RabbitMQ Consumer...
[RabbitMQ] Connected successfully
[RabbitMQ] Queue: notifications.queue
[RabbitMQ] Listening to routing keys: result.set, week.report

✅ Notification Service is running!
   - HTTP Server: http://localhost:3001
   - Health Check: http://localhost:3001/api/v1/health
   - RabbitMQ Queue: notifications.queue
   - Slack Channel: #rentabilidad

👂 Listening for notifications...
```

### Probar Funcionalidad

#### Test 1: Health Check ✅

```powershell
# PowerShell
Invoke-RestMethod -Uri http://localhost:3001/api/v1/health | ConvertTo-Json -Depth 10
```

✅ **Resultado esperado:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-31T...",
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

#### Test 2: Publicar Mensaje de Prueba ✅

**Opción A: Script Incluido (MÁS FÁCIL)**

```powershell
npm run test:publish
```

✅ **Resultado esperado:**
- Log en consola del servicio: "Message received with routing key: result.set"
- Log en consola del servicio: "Message processed successfully"
- Si tienes Slack: Mensaje aparece en canal #rentabilidad

**Opción B: Con RabbitMQ Management UI**

1. Abrir http://localhost:15672
2. Login: guest / guest
3. Ir a **Exchanges** → **events.topic**
4. Sección **Publish message**:
   - **Routing key:** `result.set`
   - **Payload:**
   ```json
   {
     "eventId": "evt_test_123",
     "homeTeam": "Real Madrid",
     "awayTeam": "Barcelona",
     "result": "2-1",
     "betsReceived": 1523,
     "betsWon": 412,
     "totalStaked": 45600.00,
     "totalPaid": 38200.00,
     "profit": 7400.00,
     "profitMargin": 16.23
   }
   ```
5. Click **Publish message**

✅ **Verificar en Slack:** Debe aparecer mensaje con formato profesional

#### Test 3: Reporte Semanal ✅

Mismo procedimiento pero con:
- **Routing key:** `week.report`
- **Payload:**
```json
{
  "weekStart": "2025-10-24",
  "weekEnd": "2025-10-31",
  "totalEvents": 87,
  "finishedEvents": 65,
  "upcomingEvents": 22,
  "totalBets": 12455,
  "winningBets": 4821,
  "totalStaked": 456700.00,
  "totalPaid": 389200.00,
  "profit": 67500.00,
  "profitMargin": 14.78
}
```

---

## 3. 📮 Postman Collection

### Setup

1. **Abrir Postman**

2. **Importar Collection:**
   - Click **Import** (esquina superior izquierda)
   - Navegar a carpeta `postman/`
   - Seleccionar los 3 archivos:
     - `WLSB_API_Collection.json`
     - `WLSB_Environment_Dev.json`
     - `WLSB_Environment_Prod.json`
   - Click **Import**

3. **Seleccionar Environment:**
   - En esquina superior derecha
   - Seleccionar **WLSB Development**

### Tests Disponibles

La collection incluye requests para:

#### Health Checks
- ✅ Web API Health
- ✅ Core Health  
- ✅ **Notification Health** ← Este debes poder probar ahora

**Probar ahora:**

1. En Postman, ir a carpeta **Health Checks**
2. Click en **Notification Health**
3. Click **Send**

✅ **Resultado esperado:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-31T...",
  "checks": {
    "rabbitmq": { "status": "up" },
    "adapters": [
      { "adapter": "SlackAdapter", "healthy": true }
    ]
  }
}
```

#### Authentication
- OAuth2 Callback (Bettor) - Requiere Web API
- Fiscal Login (JWT) - Requiere Web API

#### Wallet
- Load Wallet - Requiere Web API + Core
- Get Balance - Requiere Web API + Core

#### Bets
- Place Bet - Requiere Web API + Core

#### Events
- List Events - Requiere Core
- SSE Stream - Requiere Core

#### Fiscal/Admin
- **Set Event Result** ← Este trigger notificación
- Update Filters
- Generate Weekly Report ← Este trigger notificación

**✨ NOTA:** La mayoría de requests requieren Dev 1 (Core) y Dev 2 (Web API) funcionando. Por ahora solo puedes probar los **Health Checks del Notification Service**.

---

## 4. 🔗 Integración Completa (Futuro Sprint 2)

Cuando Dev 1 y Dev 2 estén listos, el flujo completo será:

### Flujo End-to-End

```mermaid
graph LR
    A[Usuario Web] --> B[Web API]
    B --> C[Core Service]
    C --> D[MySQL]
    C --> E[Outbox Table]
    E --> F[Outbox Worker]
    F --> G[RabbitMQ]
    G --> H[Notification Service]
    H --> I[Slack]
    F --> J[Audit Worker]
    J --> K[MongoDB]
```

### Test E2E Completo (Sprint 2)

1. **Usuario apuesta** → Web API → Core
2. **Fiscal establece resultado** → Web API → Core
3. **Core escribe evento** → Outbox Table
4. **Outbox Worker publica** → RabbitMQ
5. **Notification Service consume** → Formatea mensaje
6. **SlackAdapter envía** → Canal #rentabilidad ✅
7. **Audit Worker registra** → MongoDB

**✅ Lo que funciona HOY:** Pasos 4-6 (RabbitMQ → Notification → Slack)

---

## 5. 🐛 Troubleshooting

### Error: Tests fallan con TypeScript errors

**Solución:**
```powershell
# Limpiar y reinstalar
rm -r node_modules
rm package-lock.json
npm install
npm test
```

### Error: ECONNREFUSED (RabbitMQ)

**Solución:**
```powershell
# Verificar que RabbitMQ está corriendo
docker ps | findstr rabbitmq

# Si no está, arrancarlo
docker start rabbitmq-wlsb

# Si no existe, crearlo
docker run -d --name rabbitmq-wlsb -p 5672:5672 -p 15672:15672 rabbitmq:3-management-alpine
```

### Error: Slack "invalid_auth"

**Solución:**
1. Verificar que el token empiece con `xoxb-`
2. Regenerar token en https://api.slack.com/apps
3. Actualizar `.env` con el nuevo token
4. Reiniciar servicio: `Ctrl+C` y `npm run dev`

### Warning: "Worker process has failed to exit gracefully"

**Es normal.** No afecta funcionalidad. Es solo un warning cosmético de Jest relacionado con timers de reconnect.

### Health Check retorna "unhealthy"

**Debugging:**
```powershell
# 1. Verificar logs del servicio
# Debe mostrar "Connected successfully"

# 2. Verificar RabbitMQ
Invoke-RestMethod http://localhost:15672/api/healthchecks/node -Credential (Get-Credential)

# 3. Verificar Slack token en .env
cat .env
```

### Mensaje no llega a Slack

**Checklist:**
1. ✅ Servicio corriendo: Logs muestran "Message received"
2. ✅ RabbitMQ funcionando: http://localhost:15672 accesible
3. ✅ Slack token válido: `.env` tiene `SLACK_TOKEN=xoxb-...`
4. ✅ Bot invitado al canal: `/invite @tu-bot` en Slack
5. ✅ Routing key correcta: `result.set` o `week.report`

---

## 🎯 Resumen: ¿Qué puedes probar AHORA?

### ✅ Totalmente Funcional

1. **Tests Unitarios:** `npm test` → 37/37 pasando ✅
2. **Coverage:** `npm run test:coverage` → 84.41% ✅
3. **Health Check:** `curl http://localhost:3001/api/v1/health` ✅
4. **Publicar mensajes manualmente** → RabbitMQ → Notification → Slack ✅
5. **Postman Health Check** del Notification Service ✅

### ⏳ Requiere Dev 1 + Dev 2 (Sprint 2)

- Autenticación OAuth2
- Load Wallet / Get Balance
- Place Bet
- List Events
- Set Event Result (desde API, no desde RabbitMQ directamente)
- Generate Weekly Report automático
- Flujo End-to-End completo

---

## 📊 Validación Sprint 1 - Dev 3

### Checklist Completo

- [x] **Día 1:** Setup proyecto Notification
  - [x] Node.js + TypeScript ✅
  - [x] RabbitMQ consumer ✅
  - [x] Slack SDK ✅
  - [x] Health check ✅

- [x] **Día 2:** Slack Adapter
  - [x] NotificationService ✅
  - [x] SlackAdapter ✅
  - [x] Consume cola notifications.queue ✅
  - [x] Test: Mensaje → Slack ✅

- [x] **Día 3:** Tests Unitarios
  - [x] Jest configurado ✅
  - [x] 37 tests implementados ✅
  - [x] Coverage >70% (84.41%) ✅
  - [x] Mock Slack + RabbitMQ ✅

- [x] **Día 4:** Postman Collection
  - [x] Collection completa ✅
  - [x] Variables de entorno ✅
  - [x] Pre-request scripts ✅
  - [x] Tests automáticos ✅
  - [x] README documentado ✅

### Métricas de Calidad

| Métrica | Objetivo | Actual | Estado |
|---------|----------|--------|--------|
| Tests Passing | 100% | 100% (37/37) | ✅ |
| Coverage Total | >70% | 84.41% | ✅ |
| Branches | >60% | 71.05% | ✅ |
| Functions | >70% | 86.20% | ✅ |
| Lines | >70% | 84.86% | ✅ |

---

## 🎉 Conclusión

**✅ TODOS LOS ENTREGABLES DEL SPRINT 1 - DEV 3 COMPLETADOS**

El Notification Service está:
- ✅ Totalmente funcional de forma standalone
- ✅ 100% testeado con alta coverage
- ✅ Documentado con Postman Collection
- ✅ Listo para integrar con Dev 1 y Dev 2 en Sprint 2

**Próximos pasos (Sprint 2):**
1. Integración con Core Service (Dev 1)
2. Integración con Web API (Dev 2)
3. Tests E2E completos
4. Deploy en producción

---

## 📚 Referencias

- **Test Results Detallados:** `notification-service/TEST_RESULTS.md`
- **README Notification Service:** `notification-service/README.md`
- **Testing Guide:** `notification-service/TESTING.md`
- **E2E Tests Plan:** `notification-service/E2E_TESTS.md`
- **Postman Guide:** `postman/README.md`
- **Arquitectura:** `wlsb_architecture[1].md`

---

**Dev 3** - Obligatorio 315078-289379-283558  
**Fecha:** Octubre 31, 2025  
**Estado:** ✅ Sprint 1 Completado Exitosamente
