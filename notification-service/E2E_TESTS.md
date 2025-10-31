# E2E Tests - Notification Service (Standalone)

Este archivo documenta los tests E2E del Notification Service que **NO dependen** de Dev 1 (Core) ni Dev 2 (Web API).

## 🎯 Tests E2E Implementables (Independientes)

### ✅ Test E2E 1: RabbitMQ → Notification → Slack
**Flujo completo:**
```
Test Publisher → RabbitMQ → Notification Service → Slack API (Mock)
```

**Validaciones:**
- Mensaje llega a la cola
- Consumer lo procesa
- Slack recibe notificación formateada
- ACK correcto

### ✅ Test E2E 2: Health Check Integration
**Flujo completo:**
```
HTTP Client → Health Endpoint → Verifica RabbitMQ + Slack
```

**Validaciones:**
- Endpoint responde 200
- RabbitMQ status: connected
- Slack status: healthy
- Response time < 1s

### ✅ Test E2E 3: Error Recovery & DLQ
**Flujo completo:**
```
Mensaje inválido → Retry 3 veces → DLQ → Log error
```

**Validaciones:**
- 3 reintentos con exponential backoff
- Mensaje va a DLQ
- No bloquea otros mensajes
- Service sigue funcionando

## ❌ Tests E2E que requieren Dev 1 y Dev 2

### ❌ Test E2E: Auth → Place Bet → Verify in DB
**Dependencias:**
- Web API (Dev 2): OAuth2/JWT
- Core (Dev 1): PlaceBetUseCase
- MySQL (Dev 1): Verificación en DB

**Estado:** Pendiente integración Sprint 2

### ❌ Test E2E: Evento en outbox → RabbitMQ → Audit log
**Dependencias:**
- Core (Dev 1): Outbox table + Outbox Worker
- Core (Dev 1): Audit Worker
- MongoDB (Dev 1): Audit logs storage

**Estado:** Pendiente integración Sprint 2

## 📋 Plan de Implementación

### Fase 1: Tests E2E Standalone (Ahora)
1. Setup test environment con Docker Compose
2. Implementar Test E2E 1 (RabbitMQ → Notification)
3. Implementar Test E2E 2 (Health Check)
4. Implementar Test E2E 3 (Error Recovery)

### Fase 2: Tests E2E Integración (Sprint 2)
1. Esperar implementación Dev 1 (Core + Outbox)
2. Esperar implementación Dev 2 (Web API + Auth)
3. Implementar tests E2E originales
4. Validar flujo completo end-to-end

## 🚀 Comandos de Ejecución

```bash
# Tests E2E standalone
npm run test:e2e

# Tests E2E con Docker Compose
docker-compose -f docker-compose.e2e.yml up --abort-on-container-exit

# Tests E2E específicos
npm run test:e2e -- --testNamePattern="RabbitMQ to Slack"
```

---

**Nota:** Los tests E2E que dependen de Dev 1 y Dev 2 se implementarán en el Sprint 2 cuando esos componentes estén listos.
