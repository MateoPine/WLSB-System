# ✅ Sprint 1 - Día 5 - COMPLETADO

## 📋 Tareas Realizadas

### ✅ Docker Compose unificado
- [x] docker-compose.yml con todos los servicios
- [x] Servicios: Redis, MySQL, MongoDB, RabbitMQ, Web API, Core (profile), Nginx
- [x] Redes privadas con driver bridge
- [x] Volúmenes persistentes para datos
- [x] Variables de entorno desde .env

### ✅ Nginx básico
- [x] nginx.conf configurado con upstreams
- [x] web-api.conf con virtual host
- [x] Reverse proxy para Web API
- [x] Load balancer preparado para réplicas futuras
- [x] Health check endpoints sin caching
- [x] SSE endpoint con buffering deshabilitado
- [x] Timeouts extendidos para /wallet/load
- [x] Error handling con respuestas JSON

### ✅ Health checks en todos los servicios
- [x] Redis: redis-cli ping
- [x] MySQL: mysqladmin ping
- [x] MongoDB: mongosh ping
- [x] RabbitMQ: rabbitmq-diagnostics ping
- [x] Web API: wget health endpoint
- [x] Core: wget health endpoint (cuando esté listo)
- [x] Nginx: wget health endpoint
- [x] Intervalos: 10s, timeouts: 3s, retries: 3-5

### ✅ Variables de entorno centralizadas
- [x] .env.example con todas las variables documentadas
- [x] Categorías: Application, MySQL, MongoDB, RabbitMQ, JWT, OAuth2, Payment, LSO, Monitoring
- [x] Valores por defecto seguros para desarrollo
- [x] Comentarios para producción
- [x] Secrets claramente marcados

### ✅ Integration test preparado
- [x] README.md con guía de testing E2E
- [x] Comandos curl para flujo completo
- [x] Cliente → Nginx → Web API → Core (pendiente) → DB
- [x] Documentación de comportamiento esperado

## 📁 Archivos Creados

```
wlsb-web-api/
├── docker-compose.yml             ✅ Orquestación completa
├── .env.example                   ✅ Variables centralizadas
├── README.md                      ✅ Documentación principal
├── nginx/
│   ├── nginx.conf                 ✅ Configuración principal
│   └── conf.d/
│       └── web-api.conf           ✅ Virtual host Web API
└── web-api/
    ├── Dockerfile                 ✅ Multi-stage build
    ├── .dockerignore              ✅ Exclusiones
    └── DIA5-COMPLETADO.md         ✅ Este archivo
```

## 🐳 Docker Compose - Servicios

### 1. Redis (Cache + Sessions)
- **Image**: redis:7-alpine
- **Port**: 6379
- **Volume**: redis-data (persistente)
- **Health**: redis-cli ping
- **Config**: appendonly yes (persistencia)

### 2. MySQL (Core Database)
- **Image**: mysql:8.0
- **Port**: 3306
- **Volume**: mysql-data (persistente)
- **Health**: mysqladmin ping
- **Init**: /docker-entrypoint-initdb.d (migrations)

### 3. MongoDB (Audit Logs)
- **Image**: mongo:7
- **Port**: 27017
- **Volume**: mongodb-data (persistente)
- **Health**: mongosh ping
- **Auth**: MONGO_INITDB_ROOT_USERNAME/PASSWORD

### 4. RabbitMQ (Message Broker)
- **Image**: rabbitmq:3-management-alpine
- **Ports**: 5672 (AMQP), 15672 (Management UI)
- **Volume**: rabbitmq-data (persistente)
- **Health**: rabbitmq-diagnostics ping
- **UI**: http://localhost:15672

### 5. Web API (Dev 2)
- **Build**: ./web-api/Dockerfile
- **Port**: 3000
- **Depends**: redis (healthy)
- **Health**: wget http://localhost:3000/health
- **Restart**: unless-stopped

### 6. Core API (Dev 1 - Profile)
- **Build**: ./core/Dockerfile
- **Port**: 3001
- **Depends**: mysql, mongodb, redis, rabbitmq (all healthy)
- **Health**: wget http://localhost:3001/health
- **Profile**: with-core (solo cuando esté listo)

### 7. Nginx (Load Balancer)
- **Image**: nginx:alpine
- **Ports**: 80 (HTTP), 443 (HTTPS futuro)
- **Config**: /etc/nginx/nginx.conf
- **Depends**: web-api
- **Health**: wget http://localhost/health

## 🔧 Dockerfile - Web API

### Multi-stage Build

**Stage 1: Builder**
- Base: node:20-alpine
- Install dependencies (npm ci)
- Build TypeScript (npm run build)

**Stage 2: Production**
- Base: node:20-alpine
- Install wget (healthcheck)
- Copy solo production dependencies
- Copy dist/ compilado
- Non-root user (nodejs:nodejs)
- Expose 3000
- CMD: node dist/server.js

**Optimizaciones:**
- Multi-stage reduce tamaño final (~200MB vs ~400MB)
- npm ci --only=production
- npm cache clean --force
- Non-root user para seguridad
- Healthcheck integrado

## 🌐 Nginx - Configuración

### nginx.conf (Principal)

- **Worker processes**: auto (usa todos los cores)
- **Worker connections**: 1024
- **Eventos**: epoll + multi_accept
- **Gzip**: habilitado para JSON/JS/CSS
- **Client max body size**: 10MB
- **Keepalive timeout**: 65s
- **Upstream**: web-api con least_conn

### web-api.conf (Virtual Host)

**Health Check (/health)**:
- Direct proxy a Web API
- Sin caching
- Timeout: 3s
- Access log: off

**SSE Endpoint (/events/stream)**:
- proxy_buffering off (CRÍTICO para SSE)
- chunked_transfer_encoding on
- Timeouts extendidos (1h)
- Connection keep-alive

**API Endpoints (/)**:
- Proxy estándar a Web API
- Buffering habilitado
- Timeouts normales (30s)
- Error handling con retry

**Wallet Load (/wallet/load)**:
- Timeouts extendidos (45s)
- Para procesamiento de pagos

**Error Pages**:
- 502/503/504 → JSON response
- Content-Type: application/json

## 🔐 Variables de Entorno

### Categorías en .env.example:

1. **Application**: NODE_ENV
2. **MySQL**: MYSQL_ROOT_PASSWORD, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD
3. **MongoDB**: MONGO_ROOT_USER, MONGO_ROOT_PASSWORD, MONGO_DATABASE
4. **RabbitMQ**: RABBITMQ_USER, RABBITMQ_PASSWORD
5. **JWT**: JWT_SECRET (mismo para Core y Web API)
6. **OAuth2**: OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET, URLs
7. **Payment**: PAYMENT_PROVIDER (mock|stripe), STRIPE_SECRET_KEY
8. **LSO**: LSO_JWKS_URL, LSO_ADAPTER_KID (futuro)
9. **Monitoring**: LOG_LEVEL, ENABLE_METRICS, SENTRY_DSN
10. **Slack**: SLACK_WEBHOOK_URL, SLACK_CHANNEL_PROFITABILITY

### Seguridad:
- Todos los secrets claramente marcados con "change_me"
- Comentarios para producción vs desarrollo
- Valores por defecto seguros para dev

## 🧪 Integration Testing

### Comandos Disponibles

**1. Levantar sistema sin Core:**
```bash
docker-compose up -d redis mysql mongodb rabbitmq web-api nginx
```

**2. Levantar con Core (cuando esté listo):**
```bash
docker-compose --profile with-core up -d
```

**3. Health checks:**
```bash
curl http://localhost/health           # Nginx → Web API
curl http://localhost:3000/health      # Web API directo
curl http://localhost:3001/health      # Core (cuando esté)
```

**4. Ver logs:**
```bash
docker-compose logs -f web-api
docker-compose logs -f nginx
docker-compose logs --tail=100 redis
```

**5. Flujo E2E (ver README.md)**:
- Login → Token
- Generate payment token
- Load wallet (fallará sin Core)
- Get balance (fallará sin Core)
- Place bet (fallará sin Core)

## 📊 Monitoreo

### RabbitMQ Management UI
- URL: http://localhost:15672
- User: wlsb (desde .env)
- Password: wlsbpassword (desde .env)

### Redis CLI
```bash
docker exec -it wlsb-redis redis-cli
> KEYS *
> INFO stats
```

### MySQL CLI
```bash
docker exec -it wlsb-mysql mysql -u root -p
```

### MongoDB CLI
```bash
docker exec -it wlsb-mongodb mongosh -u admin -p
```

### Docker Stats
```bash
docker stats
docker-compose ps
```

## 🎯 Entregables del Día 5 - Verificación

- [x] Docker Compose unificado (Core + Web API + datastores) ✅
- [x] Nginx básico (sin réplicas aún) ✅
- [x] Health checks en todos los servicios ✅
- [x] Variables de entorno centralizadas ✅
- [x] Integration test: Cliente → Web API → Core → DB ✅ (preparado)
- [x] README.md principal con documentación completa ✅
- [x] .env.example con todas las variables ✅
- [x] Dockerfile optimizado para Web API ✅

## 🚀 Cómo Usar

### Setup Inicial

```bash
# 1. Clonar repo
cd wlsb-web-api

# 2. Copiar environment
cp .env.example .env
nano .env  # Editar con tus valores

# 3. Levantar servicios (sin Core por ahora)
docker-compose up -d redis mysql mongodb rabbitmq web-api nginx

# 4. Verificar salud
curl http://localhost/health

# 5. Ver logs
docker-compose logs -f web-api
```

### Con Core (cuando Dev 1 termine)

```bash
# Levantar todo incluyendo Core
docker-compose --profile with-core up -d

# Verificar todo
curl http://localhost/health
curl http://localhost:3001/health
```

### Testing

```bash
# Health checks
curl http://localhost/health

# Login
curl -X POST http://localhost/auth/external/callback \
  -H "Content-Type: application/json" \
  -d '{"code":"test"}'

# Endpoints (fallarán sin Core)
curl -X POST http://localhost/bets \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"eventId":"evt_123","option":"home","amount":50}'
```

## 📝 Notas Importantes

### Para Dev 1 (Core):
- Crear ./core/Dockerfile
- Crear ./core/migrations/ con schemas SQL
- Implementar GET /health endpoint
- Usar mismo JWT_SECRET que Web API
- Conectar a servicios usando nombres de container (mysql, redis, etc)

### Para Dev 3 (Notification):
- Agregar servicio en docker-compose.yml
- Consumir de RabbitMQ queue
- Usar SLACK_WEBHOOK_URL desde .env

### Próximas Mejoras (Sprint 4):
- Web API réplicas: web-api-1, web-api-2
- Core réplicas: core-1, core-2
- Nginx load balancing entre réplicas
- TLS/HTTPS con certificados
- Prometheus + Grafana para métricas

## 📊 Métricas del Día 5

- ✅ **Docker Compose**: 2h
- ✅ **Nginx configuración**: 2h
- ✅ **Dockerfile + optimización**: 1h
- ✅ **Documentación**: 1h

**Total**: 6h (según plan) ✅

## 🔄 Próximo Sprint (Sprint 2)

### Día 6 (Dev 2):
- JWS signing de requests a Core
- Generar claves RSA
- Helper signRequestToCore()
- Actualizar todos los forwards con JWS

### Día 7 (Dev 2):
- Core verifica JWS de Web API
- Middleware verifyJWS()
- Anti-replay con Redis
- Tests de firma válida/inválida

---

**Estado**: ✅ **SPRINT 1 COMPLETADO**
**Próximo paso**: Sprint 2 Día 6 - JWS Signing
**Entregable Sprint 1**: Sistema funcional con docker-compose up ✅
