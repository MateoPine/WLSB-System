# WLSB Web API (Service: `wlsb-web-api`)

Servicio de gateway y presentación para el sistema WLSB (World Live Sports Betting). Actúa como punto de entrada HTTP para clientes, manejando autenticación, rate limiting, cache y comunicación con el servicio Core.

**Responsabilidades principales:**
- Exposición de API REST pública (`/api/v1/*` y rutas directas)
- Autenticación OAuth2/OIDC para apostadores
- Autenticación JWT para fiscales
- Rate limiting por IP/usuario (Redis)
- Cache de respuestas (Redis)
- Server-Sent Events (SSE) para odds en tiempo real
- Firma JWS de requests hacia Core para garantizar integridad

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
# Navegar al directorio del servicio
Set-Location -Path wlsb-web-api\web-api

# Copiar archivo de environment y editar
Copy-Item .env.example .env
notepad .env
```

**Variables críticas a configurar:**
- `PORT` — Puerto del servicio (default: 3000)
- `JWT_SECRET` — Secret para tokens JWT (debe coincidir con Core)
- `REDIS_URL` — URL de Redis (default: redis://localhost:6379)
- `CORE_API_URL` — URL del servicio Core (default: http://localhost:3001)
- `OAUTH_GOOGLE_CLIENT_ID` / `OAUTH_GOOGLE_CLIENT_SECRET` — Credenciales OAuth (opcional)

### 2. Levantar el sistema

**Opción A: Con Docker Compose (todo el stack)**

```powershell
# Desde la raíz del proyecto (wlsb-web-api/)
docker-compose up -d

# Ver logs del servicio web-api
docker-compose logs -f web-api

# Verificar health a través de Nginx
Invoke-RestMethod -Uri http://localhost/health

# Verificar health directamente en Web API
Invoke-RestMethod -Uri http://localhost:3000/health
```

**Opción B: Desarrollo local (solo Web API)**

```powershell
# Levantar solo Redis (dependencia mínima)
docker-compose up -d redis

# Navegar al directorio web-api
Set-Location -Path web-api

# Instalar dependencias
npm install

# Generar claves JWS (primera vez)
npm run generate-keys

# Ejecutar en modo desarrollo
npm run dev
```

### 3. Verificar integración con Core

```powershell
# Verificar que Core esté disponible
Invoke-RestMethod -Uri http://localhost:3001/health

# Probar flujo completo (requiere Core activo)
# Ver sección "Flujo Completo (E2E)" más abajo
```

## 🔌 Endpoints principales

### Públicos (sin autenticación)

- `GET /` — Información del servicio
- `GET /health` — Health check
- `GET /.well-known/jwks.json` — JWKS público (claves JWS)

### Autenticación

- `POST /auth/external/callback` — OAuth2 callback (apostadores)
- `POST /auth/fiscal/login` — Login JWT (fiscales)
- `POST /auth/logout` — Logout
- `GET /auth/me` — Info del usuario autenticado

### Eventos y apuestas (requieren autenticación)

- `GET /events` — Listar eventos disponibles
- `GET /events/stream` — SSE para odds en tiempo real
- `POST /bets` — Realizar apuesta

### Wallet (requieren autenticación)

- `POST /wallet/load` — Cargar dinero
- `GET /wallet/balance/:email` — Consultar saldo

### Fiscales (requieren rol fiscal)

- `POST /fiscal/result` — Establecer resultado de evento
- `POST /fiscal/filters` — Actualizar filtros de eventos
- `GET /fiscal/filters` — Obtener filtros actuales

### Desarrollo (solo en NODE_ENV=development)

- `POST /dev/payment/mock-token` — Generar token de pago mock
- `POST /dev/auth/create-user` — Crear usuario de prueba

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

```powershell
# Todos los servicios
docker-compose logs -f

# Servicio específico
docker-compose logs -f web-api
docker-compose logs -f redis

# Últimas 100 líneas
docker-compose logs --tail=100 web-api

# Logs en desarrollo local
# Los logs se muestran en consola con formato estructurado
```

### RabbitMQ Management UI

```
URL: http://localhost:15672
User: wlsb (ver .env)
Password: wlsbpassword (ver .env)
```

### Métricas Redis

```powershell
# Conectar a Redis CLI
docker exec -it wlsb-redis redis-cli

# Comandos útiles para debugging
> KEYS session:*              # Ver sesiones activas
> KEYS rate:*                 # Ver rate limits
> GET email:test@example.com  # Mapping email -> userId
> TTL session:user-123        # TTL de sesión
> INFO stats                  # Estadísticas de Redis
> KEYS jti:*                  # Anti-replay tokens (JWS)
```

## 🔧 Desarrollo Local

### Setup inicial

```powershell
# Navegar al directorio web-api
Set-Location -Path web-api

# Instalar dependencias
npm install

# Configurar variables de entorno
Copy-Item .env.example .env
notepad .env

# Generar claves JWS para firmar requests (primera vez)
npm run generate-keys
```

### Comandos de desarrollo

```powershell
# Desarrollo con hot-reload (ts-node-dev)
npm run dev

# Build producción
npm run build

# Ejecutar build
npm start

# Tests unitarios
npm test

# Linting
npm run lint

# Type checking
npm run type-check
```

### Dependencias externas necesarias

```powershell
# Mínimo: Redis (para cache y sessions)
docker run -d -p 6379:6379 --name redis redis:7-alpine

# Completo: Levantar todo el stack desde raíz
Set-Location -Path ..
docker-compose up -d redis
```

## 🐳 Docker Commands

```powershell
# Build sin cache
docker-compose build --no-cache web-api

# Recrear servicio específico
docker-compose up -d --force-recreate web-api

# Ver recursos utilizados
docker stats

# Limpiar volúmenes (CUIDADO: borra datos)
docker-compose down -v

# Limpiar todo y reiniciar
docker-compose down -v
docker-compose up -d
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
├── docker-compose.yml          # Orquestación del stack completo
├── .env.example                # Variables de entorno globales
├── nginx/                      # Configuración Nginx (reverse proxy)
│   ├── nginx.conf
│   └── conf.d/
│       └── web-api.conf
└── web-api/                    # ← SERVICIO WEB API
    ├── Dockerfile
    ├── package.json
    ├── tsconfig.json
    ├── jest.config.js
    ├── .env.example            # Variables específicas del servicio
    ├── keys/                   # Claves JWS (generadas)
    │   ├── private.pem
    │   └── public.jwk
    └── src/
        ├── server.ts           # Entry point
        ├── config/             # Configuración (Redis, OAuth, RabbitMQ)
        ├── middlewares/        # Auth, rate limit, logging
        ├── routes/             # Definición de endpoints
        │   ├── auth.ts
        │   ├── bets.ts
        │   ├── events.ts
        │   ├── wallet.ts
        │   ├── fiscal.ts
        │   ├── health.ts
        │   ├── dev.ts
        │   └── jwks.ts
        ├── services/           # Lógica de servicios
        │   ├── jws.service.ts  # Firma JWS
        │   ├── jwt.service.ts  # Manejo JWT
        │   ├── cache.service.ts
        │   ├── session.service.ts
        │   ├── sse.service.ts  # Server-Sent Events
        │   └── rabbitmq.service.ts
        ├── clients/            # Clientes HTTP externos
        │   └── payment.client.ts
        ├── types/              # TypeScript types
        ├── utils/              # Utilidades (logger)
        └── scripts/            # Scripts auxiliares
            └── generateKeys.ts # Genera claves JWS
```

## ✨ Características implementadas

### Autenticación y Autorización

- ✅ OAuth2/OIDC (Google) para apostadores
- ✅ JWT para fiscales y administradores
- ✅ Middleware de autenticación con roles
- ✅ Refresh tokens y gestión de sesiones (Redis)

### Rate Limiting y Cache

- ✅ Rate limiting por IP (sliding window en Redis)
- ✅ Rate limiting por usuario autenticado
- ✅ Cache de eventos y odds (TTL configurable)
- ✅ Cache de balances de wallet

### Seguridad

- ✅ Firma JWS (RS256) de requests a Core
- ✅ Anti-replay con JTI en Redis
- ✅ Headers de seguridad (Helmet)
- ✅ CORS configurado
- ✅ Validación de inputs

### Endpoints y Features

- ✅ Server-Sent Events (SSE) para odds en tiempo real
- ✅ Integración con Payment Gateway (mock + Stripe ready)
- ✅ JWKS endpoint para verificación de firmas
- ✅ Health checks detallados
- ✅ Request logging estructurado
- ✅ Graceful shutdown

### DevOps

- ✅ Containerización Docker
- ✅ Docker Compose para stack completo
- ✅ Nginx como reverse proxy y load balancer
- ✅ Hot reload en desarrollo
- ✅ TypeScript con strict mode

## 🔐 Seguridad

- **JWT**: Tokens con exp de 24h, renovación automática
- **JWS**: Firma de requests entre servicios (Sprint 2)
- **Rate Limiting**: Redis-based sliding window
- **CORS**: Configurado en Web API
- **Helmet**: Headers de seguridad
- **Docker**: Non-root users en containers

## 🧪 Testing y Calidad

### Tests disponibles

```powershell
# Tests unitarios
npm test

# Tests con coverage
npm run test:coverage

# Type checking
npm run type-check

# Linting
npm run lint
```

### Health Check detallado

```powershell
# Health check básico
Invoke-RestMethod -Uri http://localhost:3000/health
```

**Respuesta esperada:**
```json
{
  "status": "ok",
  "timestamp": "2025-11-24T10:00:00.000Z",
  "service": "wlsb-web-api",
  "version": "1.0.0",
  "dependencies": {
    "redis": "connected",
    "core": "available"
  }
}
```

## 🔍 Debugging y Troubleshooting

### Problemas comunes

| Problema | Causa | Solución |
|----------|-------|----------|
| `Cannot connect to Redis` | Redis no está corriendo | `docker-compose up -d redis` |
| `JWT verification failed` | JWT_SECRET no coincide con Core | Verificar `.env` en ambos servicios |
| `Rate limit exceeded` | Demasiadas requests | Esperar o ajustar `RATE_LIMIT_*` en `.env` |
| `OAuth error` | Credenciales inválidas | Verificar `OAUTH_GOOGLE_*` o usar mock |
| `ECONNREFUSED Core` | Core no está disponible | Verificar `CORE_API_URL` y que Core esté corriendo |

### Logs importantes

- `🚀 Web API started` — Servicio iniciado correctamente
- `✅ Redis connected` — Conexión a Redis exitosa
- `🔑 JWS keys loaded` — Claves JWS cargadas
- `⚠️ OAuth not configured` — OAuth opcional no configurado (normal en dev)

## 📚 Documentación adicional

- **Arquitectura general**: [wlsb_architecture.md](./wlsb_architecture.md)
- **README principal**: [../README.md](../README.md)
- **Postman Collection**: `../postman/WLSB_API_Collection.json`

## 📞 Soporte

Para issues y preguntas, abrir un issue en el repositorio.

---

**Nota**: Este sistema está en desarrollo activo. Algunas funcionalidades están pendientes de integración con el Core API.
