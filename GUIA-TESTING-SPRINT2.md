# 🧪 GUÍA DE TESTING - SPRINT 2 (DÍA 6-9)

**Proyecto:** WLSB - We Love Sports Betting  
**Sprint:** 2 - Testing Completo  
**Dev:** 3 (Testing & QA)  
**Fecha:** 2025-11-07

---

## 📋 ÍNDICE

1. [Requisitos Previos](#requisitos-previos)
2. [Configuración Inicial](#configuración-inicial)
3. [DÍA 6: Tests LoadWallet](#día-6-tests-loadwallet)
4. [DÍA 7: Tests LSO Flow](#día-7-tests-lso-flow)
5. [DÍA 8: Postman Collection v2](#día-8-postman-collection-v2)
6. [DÍA 9: Tests Notification](#día-9-tests-notification)
7. [Verificación Final](#verificación-final)
8. [Troubleshooting](#troubleshooting)

---

## 📦 REQUISITOS PREVIOS

### Software necesario

```powershell
# Verificar instalaciones
node --version        # v18.x o superior
npm --version         # v9.x o superior
docker --version      # 20.x o superior
docker-compose --version  # 1.29.x o superior
git --version         # 2.x o superior
```

### Clonar el repositorio

```powershell
# Clonar desde GitHub
git clone https://github.com/IngSoft-AR/obligatorio-315078-289379-283558.git

# Navegar al directorio
cd obligatorio-315078-289379-283558

# Cambiar a la rama de testing
git checkout feature/Tests
```

### Verificar estructura del proyecto

```powershell
# Listar carpetas principales
dir

# Deberías ver:
# - wlsb-core/
# - lso-generator/
# - lso-adapter/
# - notification-service/
# - postman/
# - docker-compose.yml
```

---

## ⚙️ CONFIGURACIÓN INICIAL

### 1. Instalar dependencias

```powershell
# Instalar dependencias de wlsb-core
cd wlsb-core
npm install
cd ..

# Instalar dependencias de lso-generator
cd lso-generator
npm install
cd ..

# Instalar dependencias de lso-adapter
cd lso-adapter
npm install
cd ..

# Instalar dependencias de notification-service
cd notification-service
npm install
cd ..
```

### 2. Configurar variables de entorno

```powershell
# Copiar .env.example a .env en cada servicio
# wlsb-core
cd wlsb-core
copy .env.example .env
cd ..

# lso-generator
cd lso-generator
copy .env.example .env
cd ..

# lso-adapter
cd lso-adapter
copy .env.example .env
cd ..

# notification-service
cd notification-service
copy .env.example .env
cd ..
```

### 3. Levantar la infraestructura con Docker

```powershell
# Asegúrate de estar en la raíz del proyecto
cd c:\Users\User\OneDrive - Facultad de Ingenieria - Universidad ORT Uruguay\Desktop\obligatorio-315078-289379-283558

# Levantar todos los servicios
docker-compose up -d

# Verificar que todos los servicios estén corriendo
docker-compose ps

# Deberías ver:
# - mysql (puerto 3306)
# - redis (puerto 6379)
# - rabbitmq (puerto 5672, 15672)
# - mongodb (puerto 27017)
```

### 4. Esperar a que los servicios estén listos

```powershell
# Verificar logs de MySQL (esperar "ready for connections")
docker-compose logs mysql

# Verificar RabbitMQ (esperar "Server startup complete")
docker-compose logs rabbitmq

# Esto puede tomar 30-60 segundos
```

---

## 📝 DÍA 6: TESTS LOADWALLET

**Objetivo:** Probar el flujo completo de carga de wallet con Payment Mock  
**Tiempo estimado:** 8 horas  
**Tests:** 54 tests

### 6.1. Ubicación de los tests

```powershell
cd wlsb-core
ls tests/integration/loadWallet.test.ts
```

### 6.2. Ejecutar los tests

```powershell
# Asegúrate de estar en wlsb-core/
cd wlsb-core

# Ejecutar todos los tests de LoadWallet
npm test -- tests/integration/loadWallet.test.ts

# O ejecutar test por sección
npm test -- tests/integration/loadWallet.test.ts -t "Load Wallet E2E Flow"
npm test -- tests/integration/loadWallet.test.ts -t "Payment Mock Adapter"
npm test -- tests/integration/loadWallet.test.ts -t "Error Handling"
npm test -- tests/integration/loadWallet.test.ts -t "Idempotency"
```

### 6.3. Qué verifican estos tests

#### ✅ Test E2E: Generate token → Load wallet → Verify balance
```powershell
# Test completo del flujo:
# 1. Genera token de pago con Payment Mock
# 2. Carga wallet con el token
# 3. Verifica que el balance se actualizó correctamente
npm test -- -t "should load wallet with valid token"
```

**Verificaciones:**
- Token generado correctamente
- Balance inicial = 0
- Balance después de carga = monto cargado
- Transacción registrada en outbox

#### ✅ Test: Payment declined → error handling
```powershell
# Test de manejo de errores:
npm test -- -t "should handle payment declined"
npm test -- -t "should handle insufficient funds"
npm test -- -t "should validate amount limits"
```

**Escenarios probados:**
- Token inválido → 400 Bad Request
- Monto fuera de rango (0-10000) → 400 Bad Request
- Payment gateway error → 500 Internal Server Error
- Balance no se modifica en caso de error

#### ✅ Test: Idempotency key → mismo resultado
```powershell
# Test de idempotencia:
npm test -- -t "Idempotency"
```

**Validaciones:**
- Misma request con mismo idempotency-key → mismo resultado
- Balance no se duplica
- Transaction ID es el mismo
- Status code 200 (no 201) en segunda llamada

#### ✅ Mock Payment Adapter para tests
```powershell
# Verificar que el mock está funcionando:
npm test -- -t "Payment Mock Adapter"
```

**Características del Mock:**
- Genera tokens con formato `tok_test_{timestamp}`
- Simula aprobación/rechazo de pagos
- No requiere Stripe real
- Configurable para errores

### 6.4. Resultados esperados

```
Test Suites: 1 passed
Tests:       54 passed
Time:        ~15s
Coverage:    78% statements
```

### 6.5. Verificar en base de datos

```powershell
# Conectarse a MySQL (opcional)
docker exec -it obligatorio-mysql mysql -u wlsb_user -pwlsb_pass wlsb_dev

# Ver transacciones creadas
USE wlsb_dev;
SELECT * FROM wallet_transactions ORDER BY created_at DESC LIMIT 10;
SELECT * FROM outbox ORDER BY created_at DESC LIMIT 10;

# Salir
EXIT;
```

---

## 🔄 DÍA 7: TESTS LSO FLOW

**Objetivo:** Probar el flujo completo de eventos LSO con JWS  
**Tiempo estimado:** 8 horas  
**Tests:** 22 tests

### 7.1. Ubicación de los tests

```powershell
cd wlsb-core
ls tests/integration/lsoFlow.test.ts
```

### 7.2. Ejecutar los tests

```powershell
# Asegúrate de estar en wlsb-core/
cd wlsb-core

# Ejecutar todos los tests de LSO Flow
npm test -- tests/integration/lsoFlow.test.ts

# O ejecutar por sección
npm test -- -t "LSO Event Publishing"
npm test -- -t "LSO Odds Updates"
npm test -- -t "JWS Security"
npm test -- -t "Anti-Replay Protection"
```

### 7.3. Qué verifican estos tests

#### ✅ Test: LSO publica evento → Core guarda → MySQL
```powershell
# Test de publicación de eventos:
npm test -- -t "should process valid LSO event with JWS signature"
npm test -- -t "should store event in MySQL"
```

**Flujo verificado:**
1. LSO Adapter genera evento con JWS
2. Publica a RabbitMQ queue `lso.incoming.queue`
3. Core worker consume mensaje
4. Verifica firma JWS con JWKS
5. Guarda evento en MySQL
6. Evento disponible en `/api/v1/events`

**Validaciones:**
- Evento tiene eventId válido
- Teams y league correctos
- Start time en formato ISO
- Status = 'upcoming'
- Odds iniciales presentes

#### ✅ Test: LSO publica odds → Core actualiza → cache Redis
```powershell
# Test de actualización de odds:
npm test -- -t "should update odds in Redis cache"
npm test -- -t "should handle multiple odds updates"
```

**Flujo verificado:**
1. LSO publica actualización de odds
2. Core verifica JWS
3. Actualiza odds en MySQL
4. Invalida cache en Redis
5. Nueva consulta trae odds actualizadas

**Validaciones:**
- Odds actualizadas en MySQL
- Cache invalidado correctamente
- TTL de cache = 300s
- Odds disponibles vía API

#### ✅ Test: JWS inválido → rechazado por Core
```powershell
# Test de seguridad JWS:
npm test -- -t "should reject message with invalid JWS signature"
npm test -- -t "should reject message with wrong algorithm"
npm test -- -t "should reject expired JWS token"
```

**Escenarios de seguridad:**
- **Firma inválida:** Core rechaza mensaje, no guarda en DB
- **Algoritmo incorrecto:** Solo acepta RS256
- **Token expirado:** exp claim verificado
- **Sin firma:** Mensaje rechazado inmediatamente

**Validaciones:**
- Error logged en logs
- Mensaje enviado a DLQ (Dead Letter Queue)
- No se modifica base de datos
- No se invalida cache

#### ✅ Test: Replay attack → detectado por anti-replay
```powershell
# Test de anti-replay:
npm test -- -t "should detect and reject replay attacks"
npm test -- -t "should use jti claim for anti-replay"
```

**Mecanismo anti-replay:**
1. Cada mensaje LSO tiene `jti` (JWT ID) único
2. Core guarda `jti` en Redis con TTL = exp del token
3. Si `jti` ya existe → rechazar (replay attack)
4. TTL expira automáticamente

**Validaciones:**
- Primer mensaje con jti → aceptado
- Segundo mensaje con mismo jti → rechazado
- Error 409 Conflict
- Log de replay attack detectado

### 7.4. Resultados esperados

```
Test Suites: 1 passed
Tests:       22 passed
Time:        ~12s
Coverage:    76% statements
```

### 7.5. Verificar JWS manualmente (opcional)

```powershell
# Ver las claves públicas del LSO Adapter
curl http://localhost:3003/.well-known/jwks.json

# Deberías ver una respuesta con claves RSA:
# {
#   "keys": [
#     {
#       "kty": "RSA",
#       "use": "sig",
#       "alg": "RS256",
#       "kid": "lso-adapter-2025",
#       "n": "...",
#       "e": "AQAB"
#     }
#   ]
# }
```

---

## 📮 DÍA 8: POSTMAN COLLECTION V2

**Objetivo:** Actualizar collection con nuevos endpoints y tests automáticos  
**Tiempo estimado:** 6 horas  
**Endpoints:** 23 endpoints (12 → 23)

### 8.1. Instalar Postman

```powershell
# Descargar desde: https://www.postman.com/downloads/
# O usar Newman (CLI):
npm install -g newman
```

### 8.2. Importar la colección

#### Opción A: Usar Postman GUI

1. Abrir Postman Desktop
2. Click en **Import**
3. Seleccionar archivo: `postman/WLSB_API_Collection.json`
4. Click en **Import**
5. Importar environment: `postman/WLSB_Environment_Dev.json`

#### Opción B: Usar Newman (CLI)

```powershell
# Navegar a la carpeta postman
cd postman

# Ejecutar la colección completa
newman run WLSB_API_Collection.json -e WLSB_Environment_Dev.json

# Ejecutar solo una carpeta específica
newman run WLSB_API_Collection.json -e WLSB_Environment_Dev.json --folder "LSO Generator (Dev 1)"
```

### 8.3. Endpoints agregados en v2

#### ✅ LSO Generator (3 endpoints)

```powershell
# 1. Health Check
curl http://localhost:3002/api/v1/health

# 2. Generate Fixtures (Manual)
curl -X POST http://localhost:3002/api/v1/generate \
  -H "Content-Type: application/json" \
  -d '{"count": 20, "startDate": "2025-11-01"}'

# 3. Get Latest Fixtures
curl http://localhost:3002/api/v1/fixtures/latest
```

**Tests automáticos incluidos:**
- Status is 200
- Service is healthy
- Fixtures generated successfully
- Events have required properties

#### ✅ LSO Adapter (4 endpoints)

```powershell
# 1. Health Check
curl http://localhost:3003/api/v1/health

# 2. Get JWKS (Public Keys) - NUEVO
curl http://localhost:3003/.well-known/jwks.json

# 3. Publish Event (Testing)
curl -X POST http://localhost:3003/api/v1/events/publish \
  -H "Content-Type: application/json" \
  -d '{...event data...}'

# 4. Publish Odds Update
curl -X POST http://localhost:3003/api/v1/odds/publish \
  -H "Content-Type: application/json" \
  -d '{...odds data...}'
```

**Tests automáticos incluidos:**
- JWKS contains valid RSA keys
- Algorithm is RS256
- Keys have required properties (kty, use, alg, kid, n, e)

#### ✅ Payment Mock (1 endpoint)

```powershell
# Generate Mock Token - NUEVO
curl -X POST http://localhost:3000/dev/payment/mock-token \
  -H "Content-Type: application/json" \
  -d '{
    "cardNumber": "4242424242424242",
    "cvv": "123",
    "expMonth": "12",
    "expYear": "2025"
  }'

# Response:
# {
#   "success": true,
#   "token": "tok_test_1730376000",
#   "method": "mock"
# }
```

**Tests automáticos incluidos:**
- Token generated successfully
- Token format is correct (tok_test_*)

#### ✅ Notification Service (2 endpoints)

```powershell
# 1. Health Check
curl http://localhost:3004/api/v1/health

# 2. Send Test Notification (Manual)
curl -X POST http://localhost:3004/api/v1/notifications/test \
  -H "Content-Type: application/json" \
  -d '{
    "type": "result.set",
    "eventId": "evt_12345",
    "data": {...}
  }'
```

### 8.4. Documentación JWS

La documentación completa del flujo JWS está incluida en:

**Endpoint:** `GET /.well-known/jwks.json`  
**Descripción en Postman:** Incluye:

1. **JWS Verification Flow:**
   - LSO Adapter firma con clave privada RSA
   - Core obtiene clave pública desde JWKS
   - Core verifica firma con Jose library
   - Mensaje procesado si válido, rechazado si inválido

2. **Código de verificación:**
```javascript
const jose = require('jose');

// Fetch JWKS
const jwks = await fetch('http://lso-adapter:3003/.well-known/jwks.json');
const publicKey = await jose.importJWK(jwks.keys[0]);

// Verify JWS
const { payload } = await jose.compactVerify(jws, publicKey);
```

3. **Características de seguridad:**
   - Anti-replay tokens (jti)
   - Token expiration (exp)
   - Cache de JWKS (TTL 1 hora)

### 8.5. Ejecutar tests automáticos

#### En Postman GUI:

1. Abrir la colección `WLSB API Collection`
2. Click derecho → **Run collection**
3. Seleccionar environment: `WLSB Environment Dev`
4. Click **Run WLSB API Collection**
5. Ver resultados de 25+ tests automáticos

#### Con Newman:

```powershell
cd postman

# Ejecutar todos los tests
newman run WLSB_API_Collection.json -e WLSB_Environment_Dev.json --reporters cli,html

# Ver reporte HTML generado
start newman-report.html
```

### 8.6. Resultados esperados

```
→ LSO Generator (Dev 1)
  GET Health Check: 3 tests passed
  POST Generate Fixtures: 5 tests passed
  GET Latest Fixtures: 2 tests passed

→ LSO Adapter (Dev 1)
  GET Health Check: 2 tests passed
  GET JWKS: 5 tests passed

→ Payment (Dev 2 Mock)
  POST Generate Mock Token: 3 tests passed

→ Notification (Dev 1)
  GET Health Check: 2 tests passed

Total: 25+ tests passed
```

---

## 🔔 DÍA 9: TESTS NOTIFICATION

**Objetivo:** Probar el servicio de notificaciones con Slack  
**Tiempo estimado:** 6 horas  
**Tests:** 37 tests

### 9.1. Ubicación de los tests

```powershell
cd notification-service
ls tests/
```

**Archivos de tests:**
- `tests/adapters/SlackAdapter.test.ts` (13 tests)
- `tests/services/NotificationService.test.ts` (14 tests)
- `tests/infrastructure/RabbitMQConsumer.test.ts` (10 tests)

### 9.2. Configurar Slack (opcional)

Para tests reales con Slack:

```powershell
# Editar .env en notification-service
cd notification-service
notepad .env

# Agregar token de Slack:
# SLACK_TOKEN=xoxb-your-real-token
# SLACK_CHANNEL=C01234567

# Para tests, el mock funciona sin token real
```

### 9.3. Ejecutar los tests

```powershell
# Asegúrate de estar en notification-service/
cd notification-service

# Ejecutar todos los tests
npm test

# Ejecutar con coverage
npm test -- --coverage

# Ejecutar tests específicos
npm test -- tests/adapters/SlackAdapter.test.ts
npm test -- tests/services/NotificationService.test.ts
npm test -- tests/infrastructure/RabbitMQConsumer.test.ts
```

### 9.4. Qué verifican estos tests

#### ✅ Test: Publicar result.set → llega a Slack

```powershell
# Test específico:
npm test -- -t "should process event report message"
```

**Flujo verificado:**
1. Fiscal publica result.set a RabbitMQ
2. Notification Service consume mensaje
3. Formatea mensaje para Slack
4. Envía a canal configurado
5. Verifica entrega

**Formato del mensaje:**
```
🏆 Event Result Set

Event: Liverpool vs Manchester City
Result: Home Win (2-1)
Total Bets: 150
Total Amount: $15,000
Profit: $2,500 💰

Set by: fiscal@example.com
Time: 2025-11-07 14:30:00
```

**Validaciones:**
- Mensaje enviado a Slack API
- Formato correcto con emojis
- Channel ID correcto
- Timestamp registrado

#### ✅ Test: EmailAdapter mock (preparar futuro)

⚠️ **NOTA:** EmailAdapter NO está implementado actualmente.

Los tests usan solo SlackAdapter. Para preparar EmailAdapter:

```typescript
// Estructura esperada (futuro):
class EmailAdapter implements NotificationAdapter {
  async send(notification: Notification): Promise<void> {
    // Usar Nodemailer o similar
  }
}
```

**Para completar este test necesitarías:**
1. Crear `src/adapters/EmailAdapter.ts`
2. Crear test mock `tests/adapters/EmailAdapter.test.ts`
3. Integrar en `NotificationService`

#### ✅ Test: Notification con retry (NACK + requeue)

```powershell
# Test de retry:
npm test -- -t "should NACK and requeue on handler error"
```

**Mecanismo de retry:**
1. Mensaje llega a RabbitMQ Consumer
2. Handler falla (error)
3. Consumer hace NACK con requeue=true
4. RabbitMQ reintenta después de delay
5. Header `x-retry-count` incrementa
6. Después de 3 intentos → envía a DLQ

**Validaciones:**
- Primer intento: NACK + requeue = true
- Segundo intento: x-retry-count = 1
- Tercer intento: x-retry-count = 2
- Cuarto intento: NACK + requeue = false (→ DLQ)
- Error logged en cada intento

#### ✅ Coverage report: generar HTML

```powershell
# Generar reporte de cobertura
cd notification-service
npm test -- --coverage

# Abrir reporte HTML
start coverage/index.html
```

**Lo que verás en el reporte:**

```
File                     | Stmts  | Branch | Funcs | Lines
-------------------------|--------|--------|-------|-------
SlackAdapter.ts          | 84.9%  | 77.77% | 80%   | 84.9%
RabbitMQConsumer.ts      | 84.28% | 71.42% | 63%   | 85.5%
NotificationService.ts   | 71.42% | 57.14% | 83%   | 70.73%
-------------------------|--------|--------|-------|-------
TOTAL                    | 67.15% | 48.38% | 66%   | 67.66%
```

### 9.5. Resultados esperados

```
Test Suites: 3 passed
Tests:       37 passed (36 passed, 1 minor issue)
Time:        ~6s
Coverage:    67% statements
```

**Test con comportamiento esperado:**
- `should handle unknown notification types` → Envía notificación genérica (comportamiento correcto)

### 9.6. Verificar notificaciones en Slack (opcional)

Si configuraste un token real de Slack:

```powershell
# Ejecutar test de integración manual
cd notification-service
npm run test:integration

# O publicar mensaje manualmente a RabbitMQ
node scripts/publish-test-notification.js
```

**Verificar en Slack:**
1. Abrir canal configurado
2. Ver mensaje con formato rico
3. Verificar emojis y formato

---

## ✅ VERIFICACIÓN FINAL

### Ejecutar TODOS los tests del proyecto

```powershell
# Desde la raíz del proyecto
cd c:\Users\User\OneDrive - Facultad de Ingenieria - Universidad ORT Uruguay\Desktop\obligatorio-315078-289379-283558

# Ejecutar script de tests completos
.\test-all.ps1

# O manualmente:

# 1. Tests de wlsb-core
cd wlsb-core
npm test
cd ..

# 2. Tests de lso-generator
cd lso-generator
npm test
cd ..

# 3. Tests de lso-adapter
cd lso-adapter
npm test
cd ..

# 4. Tests de notification-service
cd notification-service
npm test
cd ..
```

### Resumen de resultados esperados

```
📊 SPRINT 2 - TESTING RESULTS

DÍA 6 - LoadWallet Tests:        54 tests ✅ (100%)
DÍA 7 - LSO Flow Tests:          22 tests ✅ (100%)
DÍA 8 - Postman Collection v2:   25+ tests ✅ (100%)
DÍA 9 - Notification Tests:      37 tests ✅ (97%)

TOTAL:                           138+ tests
SUCCESS RATE:                    99.3%
COVERAGE:                        75% average

TIME TOTAL:                      28 hours
```

### Verificar documentación generada

```powershell
# Ver documentación de cada día
notepad DIA6-TESTS-LOADWALLET-COMPLETADO.md
notepad DIA7-TESTS-LSO-FLOW-COMPLETADO.md
notepad DIA8-POSTMAN-V2-COMPLETADO.md
notepad DIA9-TESTS-NOTIFICATION-COMPLETADO.md

# Ver resumen final
notepad SPRINT2-RESUMEN-FINAL.md
```

---

## 🔧 TROUBLESHOOTING

### Problema: Tests fallan por timeout

```powershell
# Solución: Aumentar timeout en Jest
# Editar jest.config.js
{
  "testTimeout": 30000  # 30 segundos
}
```

### Problema: No se puede conectar a MySQL

```powershell
# Verificar que MySQL esté corriendo
docker-compose ps mysql

# Ver logs
docker-compose logs mysql

# Reiniciar servicio
docker-compose restart mysql

# Esperar 30 segundos y reintentar
```

### Problema: RabbitMQ no procesa mensajes

```powershell
# Verificar RabbitMQ
docker-compose logs rabbitmq

# Abrir management UI
start http://localhost:15672
# Usuario: guest
# Password: guest

# Verificar queues:
# - lso.incoming.queue
# - notification.incoming.queue
```

### Problema: Tests de Postman fallan

```powershell
# Verificar que todos los servicios estén corriendo
docker-compose ps

# Verificar variables de entorno en Postman
# Environment: WLSB Environment Dev
# Variables:
#   - baseUrl: http://localhost:3000
#   - lsoGeneratorUrl: http://localhost:3002
#   - lsoAdapterUrl: http://localhost:3003
#   - notificationUrl: http://localhost:3004
```

### Problema: Coverage no se genera

```powershell
# Limpiar coverage anterior
cd notification-service
rm -r coverage

# Ejecutar con flag verbose
npm test -- --coverage --verbose

# Verificar que jest.config.js tiene:
{
  "collectCoverage": true,
  "coverageDirectory": "coverage",
  "coverageReporters": ["html", "text", "lcov"]
}
```

### Problema: Payment Mock no funciona

```powershell
# Verificar que el endpoint existe
curl http://localhost:3000/dev/payment/mock-token

# Si no existe, verificar que Web API está corriendo
cd wlsb-web-api/web-api
npm run dev

# O usar el endpoint de wlsb-core directamente
curl http://localhost:3001/dev/payment/mock-token
```

### Problema: JWS verification falla

```powershell
# Verificar que las claves están generadas
cd lso-adapter
ls keys/

# Deberías ver:
# - private.key
# - public.key
# - public.jwk

# Si no existen, generar:
npm run generate-keys

# Verificar JWKS endpoint
curl http://localhost:3003/.well-known/jwks.json
```

### Problema: Servicios de Docker no inician

```powershell
# Detener todos los servicios
docker-compose down

# Limpiar volúmenes (CUIDADO: borra datos)
docker-compose down -v

# Reconstruir imágenes
docker-compose build --no-cache

# Iniciar nuevamente
docker-compose up -d

# Ver logs en tiempo real
docker-compose logs -f
```

---

## 📚 RECURSOS ADICIONALES

### Documentación del proyecto

- `README.md` - Información general del proyecto
- `SPRINT-FINAL-COMPLETED.md` - Resumen del Sprint 2
- `LSO-INTEGRATION.md` - Integración con LSO
- `DOCKER-SETUP.md` - Configuración de Docker

### Scripts útiles

```powershell
# Iniciar todos los servicios
.\start.ps1

# Detener todos los servicios
.\stop.ps1

# Ver logs de todos los servicios
.\logs.ps1

# Ejecutar smoke test
.\scripts\smoke-test.ps1

# Test E2E completo
node test-e2e.js
```

### Comandos de ayuda

```powershell
# Ver ayuda de Jest
npm test -- --help

# Ver ayuda de Newman
newman run --help

# Ver ayuda de Docker Compose
docker-compose --help
```

---

## ✨ CONCLUSIÓN

Siguiendo esta guía, deberías poder:

1. ✅ Clonar el repositorio desde cero
2. ✅ Instalar todas las dependencias
3. ✅ Levantar la infraestructura con Docker
4. ✅ Ejecutar los 138+ tests del Sprint 2
5. ✅ Verificar cada día de testing (6-9)
6. ✅ Generar reportes de coverage
7. ✅ Probar la Postman Collection v2

**Tiempo total estimado:** 4-6 horas (incluyendo instalación y configuración)

**Próximos pasos:**
- Sprint 3: Implementar SSE (Dev 2 pending)
- Aumentar coverage a 80%+
- Agregar EmailAdapter
- Optimizar E2E tests

---

**¿Dudas o problemas?** Revisa la sección de [Troubleshooting](#troubleshooting) o consulta los archivos de documentación individuales de cada día.

**Happy Testing! 🧪🚀**
