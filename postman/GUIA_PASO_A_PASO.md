# 🎯 Guía Paso a Paso - Testing de WLSB API

## 📋 Índice

1. [Preparación Inicial](#1-preparación-inicial)
2. [Autenticación](#2-autenticación)
3. [Gestión de Wallet](#3-gestión-de-wallet)
4. [Consultar Eventos](#4-consultar-eventos)
5. [Realizar Apuestas](#5-realizar-apuestas)
6. [Operaciones Fiscales](#6-operaciones-fiscales)
7. [Gestión de Filtros](#7-gestión-de-filtros)
8. [Reportes y Notificaciones](#8-reportes-y-notificaciones)
9. [Verificación de Servicios](#9-verificación-de-servicios)
10. [Testing Avanzado](#10-testing-avanzado)

---

## 1. Preparación Inicial

### ✅ Pre-requisitos

```bash
# Verificar que todos los servicios estén corriendo
docker ps

# Deberías ver estos contenedores HEALTHY:
# - wlsb-nginx
# - wlsb-web-api-1
# - wlsb-web-api-2
# - obligatorio-315078-289379-283558-core-1
# - obligatorio-315078-289379-283558-core-2
# - wlsb-notification
# - wlsb-payment-service
# - lso-adapter
# - lso-generator
# - wlsb-mysql
# - wlsb-mongodb
# - wlsb-redis
# - wlsb-rabbitmq
```

### 📦 Importar Colección en Postman

1. Abrir Postman
2. Click en **Import** (esquina superior izquierda)
3. Seleccionar el archivo: `WLSB_Complete_Collection.json`
4. ✅ Click en **Import**

### ⚙️ Verificar Variables

1. Click derecho en la colección → **Edit**
2. Tab **Variables**
3. Verificar que `baseUrl` = `http://localhost`

**Variables disponibles:**
- `baseUrl`: http://localhost
- `email`: test@example.com
- `accessToken`: (se auto-completa)
- `fiscalToken`: (se auto-completa)
- `eventId`: (se auto-completa)
- `betId`: (se auto-completa)

---

## 2. Autenticación

### 🔐 Paso 2.1: Login Fiscal (RECOMENDADO para testing)

**📂 Carpeta:** `1. Authentication` → `Fiscal Login`

**Endpoint:** `POST {{baseUrl}}/auth/fiscal/login`

**Body:**
```json
{
  "email": "fiscal@wlsb.com",
  "password": "fiscal_password_123"
}
```

**✅ Resultado Esperado:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "userId": "fiscal_001",
  "role": "fiscal",
  "expiresIn": 86400
}
```

**🎯 Qué Hace:**
- Autentica un usuario fiscal
- Guarda automáticamente el token en `{{fiscalToken}}`
- Válido por 24 horas

**👀 Verificar:**
- Status: `200 OK`
- Console log: "✅ Token fiscal guardado"
- Variables → `fiscalToken` tiene valor

---

### 🔐 Paso 2.2: Verificar Usuario Autenticado

**📂 Carpeta:** `1. Authentication` → `Get Current User (Me)`

**Endpoint:** `GET {{baseUrl}}/auth/me`

**Headers:**
```
Authorization: Bearer {{accessToken}}
```

**✅ Resultado Esperado:**
```json
{
  "userId": "fiscal_001",
  "email": "fiscal@wlsb.com",
  "role": "fiscal",
  "balance": 0
}
```

**🎯 Qué Hace:**
- Obtiene información del usuario autenticado
- Verifica que el token sea válido

---

## 3. Gestión de Wallet

### 💰 Paso 3.1: Consultar Saldo Actual

**📂 Carpeta:** `2. Wallet` → `Get Balance (Optimized - REQ5)`

**Endpoint:** `GET {{baseUrl}}/wallet/balance/{{email}}`

**✅ Resultado Esperado:**
```json
{
  "balance": 0.00,
  "updatedAt": "2025-11-23T22:51:34.000Z"
}
```

**🎯 Qué Hace:**
- Consulta optimizada con caché Redis (REQ5)
- Response time < 100ms (si está en caché)

**📊 Métricas:**
- ⚡ Cache hit: ~5ms
- 🔍 DB query: ~50ms

---

### 💳 Paso 3.2: Generar Token de Pago (Mock)

**📂 Carpeta:** `7. Dev & Testing` → `Generate Mock Payment Token`

**Endpoint:** `POST {{baseUrl}}/dev/payment/mock-token`

**Body:**
```json
{
  "cardNumber": "4242424242424242",
  "cvv": "123",
  "expMonth": "12",
  "expYear": "2026"
}
```

**✅ Resultado Esperado:**
```json
{
  "token": "tok_test_1732395094567",
  "cardBrand": "visa",
  "last4": "4242"
}
```

**🎯 Qué Hace:**
- Genera un token de pago mock para testing
- Guarda automáticamente el token en `{{paymentToken}}`
- Simula integración con Stripe

**💡 Tarjetas de Prueba:**
- ✅ `4242424242424242` → Success
- ❌ `4000000000000002` → Declined
- ❌ `4000000000009995` → Insufficient funds

---

### 💰 Paso 3.3: Cargar Dinero en Wallet

**📂 Carpeta:** `2. Wallet` → `Load Wallet (REQ2)`

**Endpoint:** `POST {{baseUrl}}/wallet/load`

**Body:**
```json
{
  "token": "{{paymentToken}}",
  "amount": 100
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "transactionId": "ch_abc123",
  "newBalance": 100.00,
  "amount": 100.00
}
```

**🎯 Qué Hace:**
- Procesa el pago con Payment Service (REQ2)
- Actualiza el balance de la wallet
- Invalida caché de Redis

**⚠️ Validaciones:**
- Amount: 0.01 - 10,000
- Rate limit: 10 requests/min

---

### 💰 Paso 3.4: Verificar Nuevo Saldo

**📂 Carpeta:** `2. Wallet` → `Get Balance (Optimized - REQ5)`

**Endpoint:** `GET {{baseUrl}}/wallet/balance/{{email}}`

**✅ Resultado Esperado:**
```json
{
  "balance": 100.00,
  "updatedAt": "2025-11-23T22:55:00.000Z"
}
```

**🎯 Qué Hace:**
- Confirma que el balance se actualizó correctamente

---

## 4. Consultar Eventos

### 📅 Paso 4.1: Listar Eventos Disponibles

**📂 Carpeta:** `4. Events` → `List Events (REQ5 + REQ7)`

**Endpoint:** `GET {{baseUrl}}/events?status=upcoming`

**Query Params:**
- `status`: `upcoming` (también: `live`, `finished`)
- `league`: (opcional) Ej: `Premier League`

**✅ Resultado Esperado:**
```json
[
  {
    "eventId": "evt_123",
    "homeTeam": "Real Madrid",
    "awayTeam": "Barcelona",
    "league": "La Liga",
    "status": "upcoming",
    "startTime": "2025-11-25T20:00:00Z",
    "odds": {
      "home": 2.10,
      "draw": 3.40,
      "away": 3.80
    }
  },
  ...
]
```

**🎯 Qué Hace:**
- Lista eventos con filtros aplicados (REQ7)
- Guarda automáticamente el primer `eventId`
- Excluye eventos filtrados por:
  - League blacklist
  - Max odds multiplier
  - Max single odd value

**👀 Verificar:**
- Status: `200 OK`
- Console log: "✅ Event ID guardado: evt_..."
- Variables → `eventId` tiene valor

---

### 📊 Paso 4.2: Monitorear Odds en Tiempo Real (Opcional)

**📂 Carpeta:** `4. Events` → `SSE Stream - Odds Updates`

**Endpoint:** `GET {{baseUrl}}/events/stream`

**⚠️ IMPORTANTE:** Postman no soporta bien SSE. Usar curl:

```bash
# Obtener token de Postman (Variables)
export TOKEN="eyJhbGciOiJIUzI1NiIs..."

# Conectar a SSE stream
curl -N -H "Authorization: Bearer $TOKEN" \
  http://localhost/events/stream
```

**✅ Output Esperado:**
```
event: odds-update
data: {"eventId":"evt_123","odds":{"home":2.05,"draw":3.50,"away":3.85}}

: heartbeat

event: odds-update
data: {"eventId":"evt_456","odds":{"home":1.85,"draw":3.20,"away":4.10}}
```

**🎯 Qué Hace:**
- Transmite actualizaciones de odds en tiempo real (REQ13)
- Heartbeat cada 30 segundos
- Broadcast a todos los clientes conectados

---

## 5. Realizar Apuestas

### 🎰 Paso 5.1: Colocar una Apuesta

**📂 Carpeta:** `3. Bets` → `Place Bet (REQ4)`

**Endpoint:** `POST {{baseUrl}}/bets`

**Body:**
```json
{
  "eventId": "{{eventId}}",
  "option": "home",
  "amount": 50
}
```

**Opciones válidas:**
- `home`: Equipo local gana
- `draw`: Empate
- `away`: Equipo visitante gana

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "betId": "bet_789",
  "eventId": "evt_123",
  "option": "home",
  "amount": 50.00,
  "oddValue": 2.10,
  "potentialWin": 105.00,
  "status": "pending"
}
```

**🎯 Qué Hace:**
- Valida que el evento esté disponible (REQ4)
- Verifica balance suficiente
- Aplica filtros (REQ7)
- Deduce el amount del balance
- Guarda el `betId` automáticamente

**⚠️ Validaciones:**
- Event status: `upcoming` o `live`
- amount > 0
- amount <= balance actual
- Event pasa todos los filtros

**📊 Cálculo:**
```
potentialWin = amount × oddValue
Ejemplo: 50 × 2.10 = 105.00
```

---

### 💰 Paso 5.2: Verificar Balance Después de Apostar

**📂 Carpeta:** `2. Wallet` → `Get Balance`

**Endpoint:** `GET {{baseUrl}}/wallet/balance/{{email}}`

**✅ Resultado Esperado:**
```json
{
  "balance": 50.00,
  "updatedAt": "2025-11-23T23:00:00.000Z"
}
```

**🎯 Qué Hace:**
- Confirma que el balance se redujo correctamente
- Balance anterior: 100.00
- Balance actual: 50.00 (100 - 50)

---

## 6. Operaciones Fiscales

### ⚖️ Paso 6.1: Establecer Resultado de Evento

**📂 Carpeta:** `5. Fiscal Operations` → `Set Event Result (REQ8)`

**Endpoint:** `POST {{baseUrl}}/events/result`

**Headers:**
```
Authorization: Bearer {{fiscalToken}}
```

**Body:**
```json
{
  "eventId": "{{eventId}}",
  "localGoals": 2,
  "visitorGoals": 1
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "report": {
    "eventId": "evt_123",
    "result": "2-1",
    "winner": "home",
    "betsReceived": 152,
    "betsWon": 48,
    "totalStaked": 4560.00,
    "totalPaid": 3820.00,
    "profit": 740.00,
    "profitMargin": 16.23
  }
}
```

**🎯 Qué Hace:**
1. Actualiza event status → `finished`
2. Determina ganador:
   - localGoals > visitorGoals → `home`
   - localGoals < visitorGoals → `away`
   - localGoals == visitorGoals → `draw`
3. Procesa todas las apuestas del evento
4. Paga a ganadores
5. Genera reporte de rentabilidad
6. **Envía notificación a Slack** (REQ10)

**📊 Reporte Incluye:**
- Total de apuestas recibidas
- Total de apuestas ganadoras
- Dinero apostado total
- Dinero pagado a ganadores
- Ganancia neta
- Margen de rentabilidad (%)

**⚠️ Requisitos:**
- Role: `fiscal` o `admin`
- Event debe existir
- Event status: `upcoming` o `live`

---

### 💰 Paso 6.2: Verificar Balance Actualizado (Si Ganaste)

**📂 Carpeta:** `2. Wallet` → `Get Balance`

**Endpoint:** `GET {{baseUrl}}/wallet/balance/{{email}}`

**✅ Si apostaste a "home" y ganó:**
```json
{
  "balance": 155.00,
  "updatedAt": "2025-11-23T23:10:00.000Z"
}
```

**🎯 Cálculo:**
- Balance antes de apostar: 100.00
- Apuesta: -50.00
- Balance después: 50.00
- Ganancia: +105.00 (50 × 2.10)
- **Balance final: 155.00**

---

## 7. Gestión de Filtros

### 🔍 Paso 7.1: Consultar Filtros Actuales

**📂 Carpeta:** `5. Fiscal Operations` → `Get Filters`

**Endpoint:** `GET {{baseUrl}}/filters`

**✅ Resultado Esperado:**
```json
[
  {
    "id": 1,
    "type": "league_blacklist",
    "value": "Serie B,Championship",
    "active": true,
    "updatedAt": "2025-11-20T10:00:00Z"
  },
  {
    "id": 2,
    "type": "max_odds_multiplier",
    "value": "50",
    "active": true,
    "updatedAt": "2025-11-20T15:30:00Z"
  }
]
```

**🎯 Tipos de Filtros (REQ7):**
1. **league_blacklist**: Ligas prohibidas (CSV)
2. **max_odds_multiplier**: Max valor de (home × draw × away)
3. **max_single_odd**: Max valor individual de odd

---

### ➕ Paso 7.2: Crear Nuevo Filtro

**📂 Carpeta:** `5. Fiscal Operations` → `Create Filter (REQ7)`

**Endpoint:** `POST {{baseUrl}}/filters`

**Headers:**
```
Authorization: Bearer {{fiscalToken}}
```

**Body (League Blacklist):**
```json
{
  "type": "league_blacklist",
  "value": "Serie B,League Two,Segunda Division",
  "active": true
}
```

**Body (Max Odds Multiplier):**
```json
{
  "type": "max_odds_multiplier",
  "value": "50",
  "active": true
}
```

**Body (Max Single Odd):**
```json
{
  "type": "max_single_odd",
  "value": "6.0",
  "active": true
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "filterId": 3,
  "type": "league_blacklist",
  "value": "Serie B,League Two,Segunda Division",
  "active": true
}
```

**🎯 Qué Hace:**
- Crea un nuevo filtro (REQ7)
- Aplicado automáticamente al listar eventos
- Requisito: Role `fiscal` o `admin`

---

### ✏️ Paso 7.3: Actualizar Filtro Existente

**📂 Carpeta:** `5. Fiscal Operations` → `Update Filter`

**Endpoint:** `PUT {{baseUrl}}/filters/:filterId`

**Path Variable:**
- `filterId`: `1`

**Body:**
```json
{
  "value": "Serie B,Championship,League Two,Ligue 2",
  "active": true
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "filterId": 1,
  "updated": true
}
```

---

### ❌ Paso 7.4: Eliminar Filtro

**📂 Carpeta:** `5. Fiscal Operations` → `Delete Filter`

**Endpoint:** `DELETE {{baseUrl}}/filters/:filterId`

**Path Variable:**
- `filterId`: `3`

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "filterId": 3,
  "deleted": true
}
```

---

## 8. Reportes y Notificaciones

### 📊 Paso 8.1: Generar Reporte Semanal

**📂 Carpeta:** `5. Fiscal Operations` → `Generate Weekly Report (REQ9)`

**Endpoint:** `POST {{baseUrl}}/reports/weekly`

**Headers:**
```
Authorization: Bearer {{fiscalToken}}
```

**Body:**
```json
{
  "startDate": "2025-11-17",
  "endDate": "2025-11-23"
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "message": "Weekly report sent to Slack",
  "report": {
    "weekStart": "2025-11-17",
    "weekEnd": "2025-11-23",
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
}
```

**🎯 Qué Hace (REQ9):**
1. Calcula estadísticas del período
2. Genera reporte detallado
3. **Envía automáticamente a Slack** (REQ10)
4. Requisito: Role `admin`

**📊 Métricas Incluidas:**
- Total de eventos (finished/upcoming)
- Total de apuestas (received/won)
- Dinero apostado
- Dinero pagado
- Ganancia neta
- Margen de rentabilidad

---

### 💬 Paso 8.2: Verificar Notificación en Slack

**🔗 Slack Channel:** `#rentabilidad`

**Mensaje Esperado:**
```
📊 Weekly Report (Nov 17 - Nov 23)
━━━━━━━━━━━━━━━━━━━━━━━━━
📅 Events: 87 (65 finished, 22 upcoming)
🎰 Bets: 12,455 total / 4,821 won
💰 Staked: $456,700.00
💸 Paid: $389,200.00
💵 Profit: $67,500.00
📈 Margin: 14.78%
```

**🎯 Configuración (REQ10):**
- Slack Token: `SLACK_TOKEN` en `.env`
- Channel: `rentabilidad`
- Triggers:
  - Set Event Result
  - Generate Weekly Report

---

## 9. Verificación de Servicios

### 🏥 Paso 9.1: Health Check - Web API

**📂 Carpeta:** `6. Health & Monitoring` → `Web API - Health`

**Endpoint:** `GET {{baseUrl}}/health`

**✅ Resultado Esperado:**
```json
{
  "status": "healthy",
  "timestamp": "2025-11-23T23:30:00Z",
  "checks": {
    "redis": {
      "status": "up",
      "latency": 2
    },
    "core": {
      "status": "up",
      "latency": 15
    },
    "rabbitmq": {
      "status": "up"
    }
  }
}
```

**🎯 Verifica:**
- ✅ Redis connection
- ✅ Core API connectivity
- ✅ RabbitMQ connection

---

### 🏥 Paso 9.2: Health Check - Core API

**📂 Carpeta:** `6. Health & Monitoring` → `Core API - Health`

**Endpoint:** `GET {{coreUrl}}/health`

**✅ Resultado Esperado:**
```json
{
  "status": "healthy",
  "timestamp": "2025-11-23T23:30:00Z",
  "checks": {
    "mysql": {"status": "up"},
    "mongodb": {"status": "up"},
    "redis": {"status": "up"},
    "rabbitmq": {"status": "up"}
  }
}
```

---

### 🏥 Paso 9.3: Health Check - Todos los Servicios

**Ejecutar en secuencia:**

1. ✅ Web API Health
2. ✅ Web API Ready
3. ✅ Core API Health
4. ✅ Core API Metrics
5. ✅ Notification Service Health
6. ✅ Payment Service Health
7. ✅ LSO Adapter Health
8. ✅ LSO Generator Health

**🎯 Todos deben retornar:**
- Status: `200 OK`
- `"status": "healthy"`

---

## 10. Testing Avanzado

### 🔌 Paso 10.1: Integración LSO - Generar Eventos

**📂 Carpeta:** `8. LSO Integration` → `LSO Generator - Generate Events (Manual)`

**Endpoint:** `POST {{lsoGeneratorUrl}}/generate`

**Body:**
```json
{
  "count": 10,
  "league": "Premier League"
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "eventsGenerated": 10,
  "published": true
}
```

**🎯 Qué Hace (REQ11):**
- Usa Google Gemini AI para generar eventos
- Publica a RabbitMQ
- LSO Adapter procesa y valida (JWS)
- Core almacena en MySQL

---

### 🔌 Paso 10.2: LSO - Actualizar Odds

**📂 Carpeta:** `8. LSO Integration` → `LSO Generator - Update Odds (Manual)`

**Endpoint:** `POST {{lsoGeneratorUrl}}/update-odds`

**Body:**
```json
{
  "eventIds": ["{{eventId}}"]
}
```

**✅ Resultado Esperado:**
```json
{
  "success": true,
  "oddsUpdated": 1
}
```

**🎯 Qué Hace:**
- Actualiza odds de eventos específicos
- Broadcast via SSE a clientes conectados
- Guarda en base de datos

---

### 🔌 Paso 10.3: LSO - Verificar Stats

**📂 Carpeta:** `8. LSO Integration` → `LSO Adapter - Stats`

**Endpoint:** `GET {{lsoAdapterUrl}}/stats`

**✅ Resultado Esperado:**
```json
{
  "eventsProcessed": 1245,
  "oddsProcessed": 3735,
  "lastUpdate": "2025-11-23T23:45:00Z",
  "queueSize": 5
}
```

---

## 📝 Checklist de Testing Completo

### ✅ Fase 1: Setup (5 min)
- [ ] Todos los servicios running (`docker ps`)
- [ ] Colección importada en Postman
- [ ] Variables configuradas

### ✅ Fase 2: Autenticación (2 min)
- [ ] Fiscal Login → Token guardado
- [ ] Get Current User → Info correcta

### ✅ Fase 3: Wallet (5 min)
- [ ] Get Balance → 0.00
- [ ] Generate Mock Token → Token guardado
- [ ] Load Wallet → Balance 100.00
- [ ] Get Balance → 100.00 confirmado

### ✅ Fase 4: Eventos & Apuestas (5 min)
- [ ] List Events → eventId guardado
- [ ] Place Bet → betId guardado
- [ ] Get Balance → 50.00 (confirmado descuento)

### ✅ Fase 5: Resultados (5 min)
- [ ] Set Event Result → Reporte generado
- [ ] Notificación en Slack recibida
- [ ] Get Balance → Actualizado (si ganó)

### ✅ Fase 6: Filtros (5 min)
- [ ] Get Filters → Lista actual
- [ ] Create Filter → Nuevo filtro creado
- [ ] Update Filter → Filtro modificado
- [ ] Delete Filter → Filtro eliminado

### ✅ Fase 7: Reportes (3 min)
- [ ] Generate Weekly Report → Reporte enviado
- [ ] Slack notification recibida

### ✅ Fase 8: Health Checks (3 min)
- [ ] Todos los servicios healthy

### ✅ Fase 9: LSO Integration (5 min)
- [ ] Generate Events → Eventos creados
- [ ] Update Odds → Odds actualizadas
- [ ] Stats verificadas

**⏱️ Tiempo Total Estimado: 35-40 minutos**

---

## 🐛 Troubleshooting

### ❌ Error: "404 Not Found"

**Causa:** URL incorrecta

**Solución:**
```
✅ Correcto: {{baseUrl}}/auth/fiscal/login
❌ Incorrecto: {{baseUrl}}/api/v1/auth/fiscal/login
```

---

### ❌ Error: "401 Unauthorized"

**Causa:** Token inválido o expirado

**Solución:**
1. Volver a ejecutar "Fiscal Login"
2. Verificar que el token se guardó en Variables
3. Verificar que el header usa `{{fiscalToken}}` o `{{accessToken}}`

---

### ❌ Error: "Insufficient balance"

**Causa:** Balance insuficiente para la apuesta

**Solución:**
1. Ejecutar "Get Balance" para verificar saldo
2. Ejecutar "Generate Mock Token" + "Load Wallet"
3. Intentar apuesta de nuevo

---

### ❌ Error: "Event not found"

**Causa:** eventId inválido

**Solución:**
1. Ejecutar "List Events"
2. Verificar que `{{eventId}}` se guardó correctamente
3. Verificar que el evento existe y está `upcoming` o `live`

---

### ❌ Error: "Service Unavailable"

**Causa:** Servicio no está corriendo

**Solución:**
```bash
# Verificar servicios
docker ps

# Revisar logs
docker logs [container_name]

# Reiniciar si es necesario
docker-compose restart [service]
```

---

### ❌ Error: "Rate limit exceeded"

**Causa:** Demasiados requests

**Límites:**
- `/wallet/load`: 10 req/min
- `/bets`: 50 req/min
- `/auth/*`: 20 req/min

**Solución:**
- Esperar 1 minuto
- Reintentar request

---

## 📚 Recursos Adicionales

### 🔗 Links Útiles

- **RabbitMQ Management:** http://localhost:15672 (guest/guest)
- **Slack Channel:** `#rentabilidad`
- **Colección completa:** `WLSB_Complete_Collection.json`
- **Quick Reference:** `QUICK_REFERENCE.md`

### 📖 Documentación

- REQ1-REQ11: Ver `README.md`
- Arquitectura: `docs/DOCKER-ARCHITECTURE.md`
- ADRs: `docs/adr/`

### 🎯 Casos de Uso por REQ

| REQ | Descripción | Endpoints |
|-----|-------------|-----------|
| REQ1 | Autenticación | `/auth/fiscal/login`, `/auth/external/callback` |
| REQ2 | Carga wallet | `/wallet/load`, `/dev/payment/mock-token` |
| REQ3 | Consulta saldo | `/wallet/balance/:email` |
| REQ4 | Realizar apuestas | `/bets` |
| REQ5 | Listar eventos | `/events` |
| REQ6 | Odds tiempo real | `/events/stream` (SSE) |
| REQ7 | Filtros | `/filters` (GET/POST/PUT/DELETE) |
| REQ8 | Resultados | `/events/result` |
| REQ9 | Reportes | `/reports/weekly` |
| REQ10 | Notificaciones | Automático (Slack) |
| REQ11 | LSO Integration | `/generate`, `/update-odds` |

---

## ✅ ¡Listo para Testing!

Con esta guía puedes probar **TODOS** los endpoints del sistema de forma ordenada y completa.

**🎉 Happy Testing!**

---

**👥 Dev Team 3** - Obligatorio 315078-289379-283558  
Integrantes: 315078 | 289379 | 283558
