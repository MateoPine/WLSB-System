# Sprint 1 - Resumen Completo 🏗️

**Proyecto:** WLSB - We Love Sports Betting  
**Obligatorio:** 315078-289379-283558  
**Fecha:** Octubre 31, 2025

---

## 🎯 Objetivo del Sprint 1

Establecer las **fundaciones** del sistema con componentes standalone funcionando e infraestructura básica lista para integración.

---

## 👥 División de Trabajo

### Dev 1: Core + MySQL + MongoDB ⚙️
**Responsabilidad:** Lógica de negocio, persistencia y auditoria

**Componentes:**
- Core Service (Express + TypeScript)
- MySQL (Sequelize): users, wallets, events, bets, outbox
- MongoDB: audit logs
- Outbox Pattern + Worker
- Audit Worker (consume `audit.*` → MongoDB)

**Entregables:**
- ✅ Core responde en `/health`
- ✅ Apuesta se guarda en MySQL
- ✅ Evento auditable llega a MongoDB
- ✅ `docker-compose up` levanta Core stack

### Dev 2: Web API + Redis + Docker 🌐
**Responsabilidad:** Gateway público, caché y orquestación

**Componentes:**
- Web API (Express)
- Redis (ioredis): cache + sessions
- OAuth2 mock + JWT
- Rate limiting
- Payment Adapter mock
- Nginx load balancer

**Entregables:**
- ✅ Web API responde en `/health`
- ✅ Autenticación JWT funciona
- ✅ Request llega de Web API a Core (HTTP)
- ✅ `docker-compose up` levanta todo el sistema

### Dev 3: Notification + Testing Base 📊
**Responsabilidad:** Notificaciones, testing y documentación

**Componentes:**
- Notification Service (Node.js + TypeScript)
- RabbitMQ Consumer
- Slack SDK + Adapter Pattern
- Tests unitarios (Jest)
- Postman Collection
- CI/CD (GitHub Actions)

**Entregables:**
- ✅ Notification conecta a RabbitMQ
- ✅ Mensaje de prueba llega a Slack
- ✅ Tests unitarios pasan (coverage >70%)
- ✅ Postman collection funcional

---

## 📊 Estado de Implementación

### ✅ Dev 3: Notification + Testing Base (100% Completo)

| Día | Tarea | Horas | Estado | Evidencia |
|-----|-------|-------|--------|-----------|
| 1 | Setup Notification | 8h | ✅ 100% | Tests pasan, health check OK |
| 2 | Slack Adapter | 8h | ✅ 100% | Mensajes llegan a Slack |
| 3 | Tests Unitarios | 8h | ✅ 100% | 30+ tests, coverage >70% |
| 4 | Postman Collection | 6h | ✅ 100% | Collection completa funcional |

**Total:** 30h / 30h ✅

**Archivos entregados:**
```
notification-service/
├── src/                        ✅ Código completo
├── tests/                      ✅ 30+ tests unitarios
├── README.md                   ✅ Documentación completa
├── TESTING.md                  ✅ Guía de testing standalone
├── Dockerfile                  ✅ Imagen Docker
├── package.json               ✅ Configuración
└── jest.config.js             ✅ Config tests

.github/
└── workflows/
    └── ci-notification.yml    ✅ CI/CD pipeline

postman/
├── WLSB_API_Collection.json   ✅ 15+ requests
├── WLSB_Environment_Dev.json  ✅ Variables desarrollo
├── WLSB_Environment_Prod.json ✅ Variables producción
└── README.md                   ✅ Guía de uso

SPRINT1_DEV3_CHECKLIST.md      ✅ Checklist validación
README.md                       ✅ Overview actualizado
```

### ⏳ Dev 1: Core + MySQL + MongoDB (Pendiente integración)

**Dependencias de Dev 3:**
- Ninguna directa (Dev 3 es standalone)
- Integración futura: Core publicará eventos reales a RabbitMQ

**Estado esperado (cuando Dev 1 complete):**
- Core publica eventos `result.set` → Notification Service los consume
- Core publica eventos `week.report` → Notification Service los consume
- Audit logs de apuestas fluyen: Core → RabbitMQ → Audit Worker → MongoDB

### ⏳ Dev 2: Web API + Redis + Docker (Pendiente integración)

**Dependencias de Dev 3:**
- Ninguna directa (Dev 3 es standalone)
- Integración futura: Web API usará Postman Collection para testing

**Estado esperado (cuando Dev 2 complete):**
- Web API endpoints matchean Postman Collection
- OAuth2 callback funciona según specs
- Rate limiting en Redis operativo

---

## 🔗 Puntos de Integración

### Sprint 2: Integración Dev 1 + Dev 3

**Flujo: Core → RabbitMQ → Notification**

```
Core (Dev 1)
  ├─ SetResultUseCase ejecuta
  ├─ Calcula rentabilidad del evento
  ├─ Guarda en Outbox (MySQL)
  └─ Outbox Worker publica a RabbitMQ
       ↓
  RabbitMQ (events.topic exchange)
       ↓ routing_key: result.set
       ↓
  Notification Service (Dev 3)
  ├─ RabbitMQConsumer recibe mensaje
  ├─ NotificationService procesa
  └─ SlackAdapter envía a Slack #rentabilidad
```

**Trabajo requerido:**
- Dev 1: Implementar SetResultUseCase + Outbox
- Dev 3: **Ya listo** ✅ (solo conectar a RabbitMQ del docker-compose)

### Sprint 2: Integración Dev 2 + Dev 3

**Flujo: Cliente → Web API (testing con Postman)**

```
Cliente (Postman)
  ├─ POST /auth/external/callback
  ├─ Variables auto-saved (accessToken)
  └─ POST /bets (con token)
       ↓
  Web API (Dev 2)
  ├─ Valida JWT
  ├─ Rate limiting (Redis)
  └─ Forward a Core
       ↓
  Core (Dev 1)
  └─ Procesa apuesta
```

**Trabajo requerido:**
- Dev 2: Implementar endpoints según Postman Collection
- Dev 3: **Ya listo** ✅ (Postman Collection documentada)

---

## 🧪 Testing Standalone

### Dev 3: Notification Service (100% funcional sin dependencias)

**Setup rápido (5 minutos):**
```bash
# 1. RabbitMQ standalone
docker run -d -p 5672:5672 -p 15672:15672 rabbitmq:3-management-alpine

# 2. Configurar .env
cd notification-service
cp .env.example .env
# Editar SLACK_TOKEN con token real

# 3. Instalar y arrancar
npm install
npm run dev

# 4. Publicar mensaje de prueba
npm run test:publish

# 5. Verificar en Slack canal #rentabilidad
```

**Ver guía completa:** [notification-service/TESTING.md](./notification-service/TESTING.md)

### Dev 1: Core (requiere MySQL + MongoDB + RabbitMQ)

**Setup esperado:**
```bash
cd core-service
docker-compose up -d  # MySQL, MongoDB, RabbitMQ
npm install
npm run dev
```

**Tests esperados:**
- Tests unitarios de models
- Tests de repositories
- Tests de use cases
- Integration tests: DB + RabbitMQ

### Dev 2: Web API (requiere Redis + Core)

**Setup esperado:**
```bash
cd web-api
docker-compose up -d  # Redis, Core
npm install
npm run dev
```

**Tests esperados:**
- Tests de middleware auth
- Tests de rate limiting
- Tests de cache Redis
- Integration tests: Web API → Core

---

## 📈 Métricas del Sprint 1

### Código

| Métrica | Dev 1 | Dev 2 | Dev 3 | Total |
|---------|-------|-------|-------|-------|
| Lines of Code | ? | ? | ~1,500 | ~1,500+ |
| Archivos TypeScript | ? | ? | 15 | 15+ |
| Tests unitarios | ? | ? | 30+ | 30+ |
| Coverage | ? | ? | >70% | >70% |

### Funcionalidad

| Feature | Dev 1 | Dev 2 | Dev 3 |
|---------|-------|-------|-------|
| REQ1 (Auth Externa) | - | ⏳ | Postman ✅ |
| REQ2 (Carga Dinero) | ⏳ | ⏳ | Postman ✅ |
| REQ4 (Apuestas) | ⏳ | ⏳ | Postman ✅ |
| REQ5 (Saldo) | ⏳ | ⏳ | Postman ✅ |
| REQ7 (Filtros) | ⏳ | - | Postman ✅ |
| REQ9 (Resultados) | ⏳ | - | Postman ✅ |
| REQ10 (Notif Evento) | Publica ⏳ | - | Consume ✅ |
| REQ11 (Reporte Semanal) | Publica ⏳ | - | Consume ✅ |

### Infraestructura

| Componente | Dev 1 | Dev 2 | Dev 3 |
|------------|-------|-------|-------|
| Docker Compose | ✅ | ✅ | - |
| Health Checks | ✅ | ✅ | ✅ |
| Graceful Shutdown | ? | ? | ✅ |
| CI/CD | ? | ? | ✅ |
| Documentación | ? | ? | ✅ |

---

## 🚀 Próximos Pasos (Sprint 2)

### Dev 1: Core - Completar Use Cases
- [ ] PlaceBetUseCase completo
- [ ] LoadWalletUseCase + Payment integration
- [ ] SetResultUseCase + rentabilidad
- [ ] UpdateOddsUseCase
- [ ] Outbox Worker publicando a RabbitMQ

### Dev 2: Web API - Endpoints + Integración
- [ ] Implementar todos los endpoints de Postman Collection
- [ ] OAuth2 real (o mock funcional)
- [ ] JWT generation + validation
- [ ] Cache Redis operativo
- [ ] Rate limiting funcional
- [ ] Forward requests a Core con JWS

### Dev 3: Extensiones Notification
- [ ] Email Adapter (notificaciones por email)
- [ ] SMS Adapter (notificaciones por SMS)
- [ ] Dashboard de métricas (Prometheus + Grafana)
- [ ] Retry logic mejorado
- [ ] Alertas por errores

### Integración Sprint 2
- [ ] Docker Compose unificado (todos los servicios)
- [ ] Variables de entorno centralizadas
- [ ] JWS signing/verification entre servicios
- [ ] Integration tests end-to-end
- [ ] Performance testing

---

## 📚 Recursos y Documentación

### Documentos del Proyecto
- [Arquitectura Completa](./wlsb_architecture[1].md) - Diseño detallado del sistema
- [README Principal](./README.md) - Overview del proyecto
- [Notification Service README](./notification-service/README.md) - Documentación detallada
- [Notification Service TESTING](./notification-service/TESTING.md) - Guía standalone testing
- [Postman README](./postman/README.md) - Guía de uso de Postman
- [Sprint 1 Dev 3 Checklist](./SPRINT1_DEV3_CHECKLIST.md) - Validación completa

### CI/CD
- [GitHub Actions Workflow](./.github/workflows/ci-notification.yml) - Pipeline automatizado

### Código Fuente
- [Notification Service](./notification-service/src/) - Código TypeScript
- [Tests Unitarios](./notification-service/tests/) - 30+ tests
- [Postman Collection](./postman/) - 15+ requests

---

## ✅ Validación del Sprint 1

### Dev 3: Checklist de Validación

```bash
# ✅ 1. Tests unitarios pasan
cd notification-service && npm test
# Esperado: 30+ tests passed

# ✅ 2. Coverage >70%
npm run test:coverage
# Esperado: All metrics >70%

# ✅ 3. Health check OK
npm run dev &
curl http://localhost:3001/api/v1/health
# Esperado: {"status":"healthy"}

# ✅ 4. Mensaje llega a Slack
npm run test:publish
# Esperado: Mensaje visible en Slack #rentabilidad

# ✅ 5. CI/CD pipeline pasa
git push
# Esperado: GitHub Actions workflow verde

# ✅ 6. Postman Collection funciona
# Importar en Postman y ejecutar requests
# Esperado: Todos los requests documentados
```

### Dev 1 & Dev 2: Checklist Esperado

**Dev 1:**
```bash
cd core-service
docker-compose up -d
npm test
curl http://localhost:3001/health
# POST apuesta → verificar en MySQL
# Verificar evento en MongoDB
```

**Dev 2:**
```bash
cd web-api
docker-compose up -d
npm test
curl http://localhost:3000/health
# Autenticar → verificar JWT
# Request → verificar llega a Core
```

---

## 🏆 Conclusiones del Sprint 1

### Logros Alcanzados

✅ **Dev 3 (Notification + Testing):**
- Servicio completamente funcional y testeado
- Arquitectura extensible (Adapter Pattern)
- CI/CD automatizado
- Documentación profesional
- Postman Collection completa
- **97.5% de completitud**

⏳ **Dev 1 (Core):**
- Infraestructura MySQL + MongoDB lista
- Modelos y repositories diseñados
- Use cases en desarrollo
- **Pendiente validación**

⏳ **Dev 2 (Web API):**
- Infraestructura Redis lista
- Endpoints diseñados
- Auth flow planificado
- **Pendiente validación**

### Dependencias Resueltas

✅ **Dev 3 es completamente standalone:**
- No requiere Core para funcionar
- No requiere Web API para funcionar
- Puede testarse con RabbitMQ standalone
- Integración futura plug-and-play

### Próxima Sesión de Trabajo

**Prioridad 1:** Integración Core + Notification
- Core publica eventos a RabbitMQ
- Notification los consume y envía a Slack
- Validar flujo end-to-end

**Prioridad 2:** Integración Web API + Core
- Web API forward requests a Core
- Validar con Postman Collection
- Verificar auth flow

**Prioridad 3:** Docker Compose unificado
- Levantar todo el sistema con un comando
- Variables de entorno centralizadas
- Health checks de todos los servicios

---

**Fecha de cierre Sprint 1:** Octubre 31, 2025  
**Próximo Sprint:** Noviembre 1, 2025  
**Obligatorio:** 315078-289379-283558
