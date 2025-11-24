# WLSB - World Live Soccer Bets Platform (Service: `wlsb-web-api`)

Este README describe cómo trabajar con el servicio `wlsb-web-api` (Web API / Gateway) en este repositorio. Contiene instrucciones enfocadas en levantar y desarrollar sólo el servicio web y sus dependencias locales (Redis, MySQL, MongoDB, RabbitMQ, Nginx).

## 📋 Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│                         Cliente                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ HTTP
                     ▼
            ┌────────────────┐
            │     Nginx      │  (Load Balancer)
            └────────┬───────┘
                     │
                     │
        ┌────────────┴────────────┐
        │                         │
        ▼                         ▼
┌──────────────┐          ┌──────────────┐
│   Web API    │◄────────►│     Redis    │ (Cache + Sessions)
└──────┬───────┘          └──────────────┘
       │
       │ HTTP (JWS signed)
       │
       ▼
┌──────────────┐
│  Core API    │◄─────────┐
└──────┬───────┘          │
       │                  │
       │                  │
       ├──────────────────┼───────────────┐
       │                  │               │
       ▼                  ▼               ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│    MySQL     │  │   MongoDB    │  │  RabbitMQ    │
│  (Core DB)   │  │ (Audit Logs) │  │  (Events)    │
└──────────────┘  └──────────────┘  └──────┬───────┘
                                            │
                                            ▼
                                    ┌──────────────┐
                                    │ Notification │
                                    │   Service    │
                                    └──────────────┘
```

## 🚀 Quick Start

### Prerequisitos

- Docker Desktop (con Docker Compose)
- PowerShell (Windows)
- Node.js >= 20 (solo para desarrollo local)

### 1. Configuración

```powershell
# Clonar repositorio
git clone <repository-url>
Set-Location -Path wlsb-web-api

# Copiar archivo de environment y editar (PowerShell)
Copy-Item .env.example .env
notepad .env
```

### 2. Levantar el sistema (servicio local)

```powershell
# Levantar dependencias y el servicio Web API usando el docker-compose local
docker-compose -f docker-compose.yml up -d redis mysql mongodb rabbitmq web-api nginx

# Ver logs del servicio web-api
docker-compose -f docker-compose.yml logs -f web-api

# Verificar health (PowerShell)
Invoke-RestMethod -Uri http://localhost/health
```

### 3. Cuando Core esté listo (Dev 1)

```powershell
# Levantar con Core profile (si está definido en este servicio)
docker-compose -f docker-compose.yml --profile with-core up -d

# Verificar salud del sistema y del Core
Invoke-RestMethod -Uri http://localhost/health
Invoke-RestMethod -Uri http://localhost:3001/health
```

## 📦 Servicios

| Servicio | Puerto | Descripción | Estado |
|----------|--------|-------------|--------|
| Nginx | 80, 443 | Load Balancer / Reverse Proxy | ✅ Listo |
| Web API | 3000 | API Gateway + Presentación | ✅ Listo |
| Core API | 3001 | Lógica de negocio | ⏳ Dev 1 |
| Redis | 6379 | Cache + Sessions | ✅ Listo |
| MySQL | 3306 | Base de datos Core | ✅ Listo |
| MongoDB | 27017 | Audit Logs | ✅ Listo |
| RabbitMQ | 5672, 15672 | Message Broker | ✅ Listo |

## 🧪 Testing

### Health Checks

```powershell
# Nginx (load balancer)
Invoke-RestMethod -Uri http://localhost/health

# Web API (directo)
Invoke-RestMethod -Uri http://localhost:3000/health

# Core API (cuando esté listo)
Invoke-RestMethod -Uri http://localhost:3001/health
```

### Flujo Completo (E2E)

```powershell
# 1. Login (OAuth mock)
$resp = Invoke-RestMethod -Method Post -Uri http://localhost/auth/external/callback -ContentType 'application/json' -Body (@{ code = 'test-user' } | ConvertTo-Json)
$TOKEN = $resp.token

# 2. Generar payment token (dev endpoint)
$payResp = Invoke-RestMethod -Method Post -Uri http://localhost/dev/payment/mock-token -ContentType 'application/json' -Body (@{ cardNumber = '4532015112830366'; expiryMonth = 12; expiryYear = 2026 } | ConvertTo-Json)
$PAYMENT_TOKEN = $payResp.token

# 3. Cargar wallet
Invoke-RestMethod -Method Post -Uri http://localhost/wallet/load -Headers @{ Authorization = "Bearer $TOKEN" } -ContentType 'application/json' -Body (@{ amount = 100; paymentToken = $PAYMENT_TOKEN } | ConvertTo-Json)

# 4. Ver balance
Invoke-RestMethod -Uri "http://localhost/wallet/balance/test@example.com" -Headers @{ Authorization = "Bearer $TOKEN" }

# 5. Realizar apuesta
Invoke-RestMethod -Method Post -Uri http://localhost/bets -Headers @{ Authorization = "Bearer $TOKEN" } -ContentType 'application/json' -Body (@{ eventId = 'evt_123'; option = 'home'; amount = 50 } | ConvertTo-Json)
```

## 📊 Monitoring

### Logs

```bash
# Todos los servicios
docker-compose logs -f

# Servicio específico
docker-compose logs -f web-api
docker-compose logs -f redis
docker-compose logs -f mysql

# Últimas 100 líneas
docker-compose logs --tail=100 web-api
```

### RabbitMQ Management UI

```
URL: http://localhost:15672
User: wlsb (ver .env)
Password: wlsbpassword (ver .env)
```

### Métricas Redis

```bash
# Conectar a Redis CLI
docker exec -it wlsb-redis redis-cli

# Comandos útiles
> KEYS *
> GET session:user-123
> GET email:test@example.com
> GET wallet:user-123
> TTL session:user-123
> INFO stats
```

## 🔧 Desarrollo Local

### Web API (Dev 2)

```bash
cd web-api

# Instalar dependencias
npm install

# Configurar .env local
cp .env.example .env
nano .env

# Levantar Redis standalone
docker-compose up -d redis

# Desarrollo con hot-reload
npm run dev

# Build
npm run build

# Tests
npm test

# Linting
npm run lint
```

## 🐳 Docker Commands

```powershell
# Build sin cache (archivo local)
docker-compose -f docker-compose.yml build --no-cache web-api

# Recrear servicio específico
docker-compose -f docker-compose.yml up -d --force-recreate web-api

# Ver recursos utilizados
docker stats

# Limpiar volúmenes (CUIDADO: borra datos)
docker-compose -f docker-compose.yml down -v

# Limpiar todo y reiniciar
docker-compose -f docker-compose.yml down -v
docker-compose -f docker-compose.yml up -d
```

## 📝 Variables de Entorno

Ver `.env.example` para todas las variables disponibles.

**Críticas:**
- `JWT_SECRET`: Debe ser la misma en Core y Web API
- `MYSQL_PASSWORD`: Password de MySQL
- `MONGO_ROOT_PASSWORD`: Password de MongoDB
- `RABBITMQ_PASSWORD`: Password de RabbitMQ

**Configurables:**
- `NODE_ENV`: development | production
- `PAYMENT_PROVIDER`: mock | stripe
- `OAUTH_*`: Configuración OAuth2

## 🏗️ Estructura del Proyecto

```
wlsb-web-api/
├── docker-compose.yml          # Orquestación completa
├── .env.example                # Template de variables
├── nginx/                      # Configuración Nginx
│   ├── nginx.conf
│   └── conf.d/
│       └── web-api.conf
├── web-api/                    # Web API (Dev 2) ✅
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── server.ts
│   │   ├── config/
│   │   ├── middlewares/
│   │   ├── routes/
│   │   ├── services/
│   │   └── types/
│   └── dist/                   # Build output
└── core/                       # Core API (Dev 1) ⏳
    ├── Dockerfile
    ├── package.json
    └── src/
```

## 🎯 Sprint 1 - Estado Actual

### ✅ Completado (Dev 2)

- Día 1: Setup + Endpoints básicos + Redis
- Día 2: Autenticación JWT + OAuth mock
- Día 3: Endpoints principales + Rate limiting
- Día 4: Cache Redis + Payment mock
- Día 5: Docker Compose + Nginx ← **AHORA**

### ⏳ Pendiente (Dev 1)

- Core API completo
- MySQL schemas y migrations
- MongoDB audit workers
- RabbitMQ outbox pattern

### ⏳ Pendiente (Dev 3)

- Notification Service
- Tests E2E completos
- Postman Collection

## 🔐 Seguridad

- **JWT**: Tokens con exp de 24h, renovación automática
- **JWS**: Firma de requests entre servicios (Sprint 2)
- **Rate Limiting**: Redis-based sliding window
- **CORS**: Configurado en Web API
- **Helmet**: Headers de seguridad
- **Docker**: Non-root users en containers

## 🚧 Próximos Sprints

### Sprint 2 (Días 6-10)
- JWS signing entre servicios
- LSO Generator + Adapter
- SSE para odds real-time
- Payment Adapter real (Stripe)

### Sprint 3 (Días 11-15)
- SetResult use case (fiscales)
- UpdateFilters (admin/fiscales)
- Weekly reports
- Tests E2E completos

### Sprint 4 (Días 16-20)
- Réplicas Web API + Core
- Performance tuning
- Load testing (10x)
- Documentación final

## 📚 Documentación

- **Web API**:
  - [DIA1-COMPLETADO.md](./web-api/DIA1-COMPLETADO.md)
  - [DIA2-COMPLETADO.md](./web-api/DIA2-COMPLETADO.md)
  - [DIA3-COMPLETADO.md](./web-api/DIA3-COMPLETADO.md)
  - [DIA4-COMPLETADO.md](./web-api/DIA4-COMPLETADO.md)
  - [TESTING-AUTH.md](./web-api/TESTING-AUTH.md)
  - [TESTING-DIA3.md](./web-api/TESTING-DIA3.md)
  - [TESTING-DIA4.md](./web-api/TESTING-DIA4.md)

- **Arquitectura**:
  - [wlsb_architecture.md](./wlsb_architecture.md)
  - [ArquitecturaObli.txt](./ArquitecturaObli.txt)

## 🤝 Equipo

- **Dev 1**: Core API + MySQL + MongoDB
- **Dev 2**: Web API + Redis + Docker (este proyecto)
- **Dev 3**: Notification Service + Testing

## 📞 Soporte

Para issues y preguntas, abrir un issue en el repositorio.

---

**Nota**: Este sistema está en desarrollo activo. Algunas funcionalidades están pendientes de integración con el Core API.
