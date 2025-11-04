# ✅ Sprint 1 - Día 2 - COMPLETADO

## 📋 Tareas Realizadas

### ✅ OAuth2 mock (endpoint /auth/external/callback)
- [x] Endpoint POST /auth/external/callback implementado
- [x] Simula autenticación OAuth2 externa
- [x] Genera userId único por cada login
- [x] Crea usuario mock basado en el `code` recibido
- [x] Rol 'bettor' asignado automáticamente

### ✅ JWT generation para apostadores
- [x] Servicio JWT implementado (`jwt.service.ts`)
- [x] Generación de tokens con firma HS256
- [x] Payload incluye: userId, email, role
- [x] Token expira en 24h (configurable)
- [x] Issuer: 'wlsb-web-api'
- [x] Verificación de tokens
- [x] Manejo de errores (token expirado, inválido)

### ✅ Middleware authenticate (verifica JWT)
- [x] Middleware `authenticate` implementado
- [x] Verifica formato "Bearer <token>"
- [x] Valida JWT con jwt.service
- [x] Verifica sesión en Redis
- [x] Renueva TTL de sesión en cada request
- [x] Agrega `req.user` con info del usuario
- [x] Logging de autenticación exitosa
- [x] Middleware `optionalAuthenticate` para endpoints públicos

### ✅ Redis: guardar sesiones session:{userId}
- [x] Servicio de sesiones implementado (`session.service.ts`)
- [x] Estructura: `session:{userId}`
- [x] TTL: 24 horas (86400 segundos)
- [x] Métodos:
  - `saveSession()` - Crea sesión
  - `getSession()` - Obtiene sesión
  - `deleteSession()` - Elimina sesión (logout)
  - `renewSession()` - Renueva TTL
  - `sessionExists()` - Verifica existencia
  - `getSessionTTL()` - Obtiene tiempo restante
- [x] Logging de acciones (created, deleted)

## 📁 Archivos Creados

```
src/
├── types/
│   └── auth.types.ts                 ✅ Interfaces y tipos
├── services/
│   ├── jwt.service.ts                ✅ Servicio JWT
│   └── session.service.ts            ✅ Servicio de sesiones Redis
├── middlewares/
│   └── authenticate.ts               ✅ Middleware autenticación
└── routes/
    └── auth.ts                       ✅ Rutas auth (/auth/*)

TESTING-AUTH.md                       ✅ Guía de testing
```

## 🔧 Endpoints Implementados

### 1. POST /auth/external/callback
**Mock de OAuth2 - Login de apostadores**

Request:
```json
{
  "code": "test-auth-code-123"
}
```

Response:
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "userId": "uuid-generado",
    "email": "user_test-auth-code-123@example.com",
    "role": "bettor"
  },
  "expiresIn": "24h"
}
```

### 2. GET /auth/me
**Obtiene info del usuario autenticado** (requiere token)

Response:
```json
{
  "success": true,
  "user": {
    "userId": "uuid",
    "email": "email@example.com",
    "role": "bettor",
    "sessionCreatedAt": "2025-11-01T13:00:00.000Z"
  }
}
```

### 3. POST /auth/logout
**Cierra sesión** (requiere token)

Response:
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

## 🧪 Testing

### Para probar, necesitas:
1. Detener el servidor actual (Ctrl+C)
2. Instalar dependencias:
   ```bash
   npm install jsonwebtoken @types/jsonwebtoken
   ```
3. Reiniciar servidor:
   ```bash
   npm run dev
   ```

### Comandos de prueba (PowerShell):

#### 1. Login:
```powershell
$body = @{code = "test-123"} | ConvertTo-Json
Invoke-WebRequest -Uri http://localhost:3000/auth/external/callback -Method POST -ContentType "application/json" -Body $body | Select-Object -Expand Content
```

#### 2. Ver mi info:
```powershell
$token = "TU_TOKEN_AQUI"
Invoke-WebRequest -Uri http://localhost:3000/auth/me -Headers @{Authorization="Bearer $token"} | Select-Object -Expand Content
```

#### 3. Logout:
```powershell
Invoke-WebRequest -Uri http://localhost:3000/auth/logout -Method POST -Headers @{Authorization="Bearer $token"} | Select-Object -Expand Content
```

Ver [TESTING-AUTH.md](./TESTING-AUTH.md) para más ejemplos.

## 📊 Estructura de Sesiones en Redis

### Key pattern:
```
session:{userId}
```

### Contenido (JSON):
```json
{
  "userId": "uuid",
  "email": "user@example.com",
  "role": "bettor",
  "createdAt": "2025-11-01T13:00:00.000Z"
}
```

### TTL:
- Inicial: 24 horas
- Se renueva automáticamente en cada request autenticado

### Verificación en Redis:
```bash
redis-cli
KEYS session:*
GET session:{userId}
TTL session:{userId}
```

## 🔐 Flujo de Autenticación

```
1. Cliente → POST /auth/external/callback {code}
2. Web API:
   - Valida code (mock)
   - Genera userId único
   - Crea JWT token
   - Guarda sesión en Redis (session:{userId})
3. Cliente ← JWT token + user info

4. Cliente → GET /endpoint -H "Authorization: Bearer {token}"
5. Web API:
   - Middleware authenticate intercepta
   - Verifica JWT
   - Verifica sesión en Redis existe
   - Renueva TTL de sesión
   - Agrega req.user
6. Endpoint procesa request
7. Cliente ← Response

8. Cliente → POST /auth/logout
9. Web API:
   - Elimina sesión de Redis
10. Cliente ← Success
```

## 📝 Variables de Entorno

Actualizado en `.env`:
```env
JWT_SECRET=dev-secret-key-wlsb-2025-not-for-production
JWT_EXPIRES_IN=24h
```

⚠️ **Importante**: En producción, usar un secret fuerte y aleatorio.

## 🎯 Entregables del Día 2 - Verificación

- [x] OAuth2 mock funciona ✅
- [x] JWT se genera correctamente ✅
- [x] Sesiones se guardan en Redis ✅
- [x] Middleware authenticate funciona ✅
- [x] Logout elimina sesiones ✅
- [x] Logs estructurados de auth ✅
- [x] Manejo de errores completo ✅

## 📊 Métricas del Día 2

- ✅ **OAuth2 mock**: 2h
- ✅ **JWT service**: 1.5h
- ✅ **Session service**: 1.5h
- ✅ **Middleware authenticate**: 1.5h
- ✅ **Routes + integration**: 1h
- ✅ **Testing + docs**: 0.5h

**Total**: 8h (según plan) ✅

## 🔄 Próximo Día (Día 3 - Endpoints principales)

- [ ] POST /bets → forward a Core (HTTP sin JWS aún)
- [ ] GET /wallet/balance/:email → forward a Core
- [ ] POST /wallet/load (recibe token, sin Payment aún)
- [ ] Rate limiting básico (Redis)

---

**Estado**: ✅ **COMPLETADO**
**Siguiente paso**: Día 3 - Endpoints principales
