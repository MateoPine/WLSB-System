# WLSB Web API

Gateway y capa de presentación para el sistema de apuestas en vivo WLSB.

## 📋 Descripción

Este servicio actúa como punto de entrada público para la plataforma WLSB, manejando:
- Autenticación de usuarios (OAuth2 para apostadores, JWT para fiscales)
- Rate limiting y seguridad
- Caché de datos de alta frecuencia (Redis)
- Comunicación con el Core API
- Server-Sent Events (SSE) para actualizaciones en tiempo real

## 🛠️ Tecnologías

- **Runtime**: Node.js + TypeScript
- **Framework**: Express.js
- **Cache**: Redis (ioredis)
- **HTTP Client**: Axios

## 📦 Instalación

```bash
# Instalar dependencias
npm install

# Copiar archivo de entorno
cp .env.example .env
```

## ⚙️ Configuración

Editar el archivo `.env`:

```env
NODE_ENV=development
PORT=3000

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# Core API
CORE_API_URL=http://localhost:3001

# JWT (configurar en Sprint 1 Día 2)
JWT_SECRET=your-secret-key-here
JWT_EXPIRES_IN=24h
```

## 🚀 Ejecución

```bash
# Desarrollo (con hot reload)
npm run dev

# Build de producción
npm run build

# Iniciar producción
npm start

# Type checking
npm run type-check
```

## 📡 Endpoints - Sprint 1 Día 2

### Health Check
```http
GET /health
```

### Listar Eventos
```http
GET /events
```

### 🔐 Autenticación

#### OAuth2 Mock Login
```http
POST /auth/external/callback
Content-Type: application/json

{
  "code": "test-auth-code-123"
}
```

#### Obtener info del usuario
```http
GET /auth/me
Authorization: Bearer <token>
```

#### Logout
```http
POST /auth/logout
Authorization: Bearer <token>
```

Ver [TESTING-AUTH.md](./TESTING-AUTH.md) para ejemplos detallados de testing.

## 📝 Logging

Todos los requests incluyen un `requestId` único para trazabilidad.

**Request log**:
```json
{
  "type": "request",
  "requestId": "a1b2c3d4-e5f6-...",
  "method": "GET",
  "path": "/events",
  "query": {},
  "ip": "192.168.1.100",
  "userAgent": "curl/7.68.0",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Response log**:
```json
{
  "type": "response",
  "requestId": "a1b2c3d4-e5f6-...",
  "method": "GET",
  "path": "/events",
  "statusCode": 200,
  "duration": "45ms",
  "timestamp": "2025-01-15T10:30:00.045Z"
}
```

## 📂 Estructura del Proyecto

```
web-api/
├── src/
│   ├── config/
│   │   └── redis.ts              # Configuración de Redis
│   ├── middlewares/
│   │   ├── requestLogger.ts      # Middleware de logging con requestId
│   │   └── authenticate.ts       # Middleware de autenticación JWT ✨
│   ├── services/
│   │   ├── jwt.service.ts        # Servicio de JWT ✨
│   │   └── session.service.ts    # Servicio de sesiones en Redis ✨
│   ├── types/
│   │   └── auth.types.ts         # Tipos para autenticación ✨
│   ├── routes/
│   │   ├── health.ts             # Endpoint de health check
│   │   ├── events.ts             # Endpoint de eventos
│   │   └── auth.ts               # Endpoints de autenticación ✨
│   └── server.ts                 # Servidor principal
├── dist/                         # Build de TypeScript (generado)
├── .env                          # Variables de entorno (no versionado)
├── .env.example                  # Template de variables
├── TESTING-AUTH.md               # Guía de testing de auth ✨
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

✨ = Nuevo en Día 2

## 🔄 Próximos Pasos (Siguientes Días)

### ~~Día 2 - Auth + JWT~~ ✅ COMPLETADO
- [x] OAuth2 mock endpoint
- [x] JWT generation para apostadores
- [x] Middleware authenticate
- [x] Sesiones en Redis

### Día 3 - Endpoints principales
- [ ] POST /bets (forward a Core)
- [ ] GET /wallet/balance/:email
- [ ] POST /wallet/load
- [ ] Rate limiting básico

### Día 4 - Cache + Payment Mock
- [ ] Cache email→userId
- [ ] Cache wallet balance
- [ ] Payment Adapter mock
- [ ] POST /dev/payment/mock-token

### Día 5 - Docker Compose
- [ ] Docker Compose maestro
- [ ] Nginx load balancer
- [ ] Health checks
- [ ] Integration tests

## 🧪 Testing

```bash
# Ejecutar tests
npm test

# Con coverage
npm test -- --coverage
```

## 🐛 Troubleshooting

### Redis no conecta
```bash
# Verificar que Redis esté corriendo
redis-cli ping
# Debe responder: PONG
```

### Core API no responde
Verificar que el Core esté corriendo en `http://localhost:3001` y responda en `/health`.

## 👥 Equipo

- **Dev 2**: Web API + Redis + Docker

## 📄 Licencia

MIT
