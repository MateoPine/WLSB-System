# Sprint 3 - Día 11: Fiscal Login JWT

## ✅ Implementación Completada

Se ha implementado exitosamente el sistema de autenticación local para usuarios fiscales y administradores con JWT.

## 🎯 Funcionalidades Implementadas

### Web API
1. **Endpoint `/auth/fiscal/login`**
   - Autentica usuarios con email + password
   - Valida credenciales contra Core
   - Genera JWT con rol incluido
   - Guarda sesión en Redis (TTL 24h)
   - Solo permite roles `fiscal` y `admin`

2. **Middleware `authenticate`** (ya existía)
   - Verifica JWT en header `Authorization: Bearer <token>`
   - Valida sesión activa en Redis
   - Adjunta `req.user` con datos del usuario
   - Renueva TTL de sesión automáticamente

3. **Tipos actualizados** (`auth.types.ts`)
   - `FiscalLoginRequest`
   - `ValidateUserRequest`
   - `ValidateUserResponse`

### Core
1. **Endpoint `/internal/users/validate`**
   - Valida email + password
   - Usa bcrypt para verificar password hasheado
   - Retorna datos del usuario si es válido

2. **Modelo User actualizado**
   - Campo `password` (nullable)
   - Método `validatePassword()` con bcrypt
   - Método estático `hashPassword()` para seeders

3. **Migración 005**
   - Agrega columna `password` a tabla `users`

4. **Seeder actualizado**
   - Crea usuarios con passwords hasheados:
     - `fiscal@wlsb.com` / `fiscal123`
     - `admin@wlsb.com` / `admin123`

## 🚀 Setup e Instalación

### 1. Instalar dependencias

```powershell
# En wlsb-core
cd wlsb-core
npm install

# bcrypt ya está instalado (v6.0.0)
```

### 2. Configurar variables de entorno

Copiar `.env.example` a `.env` en ambos servicios:

**wlsb-web-api/web-api/.env**
```env
NODE_ENV=development
PORT=3000

REDIS_HOST=localhost
REDIS_PORT=6379

CORE_API_URL=http://localhost:3001

JWT_SECRET=your-super-secret-jwt-key-change-in-production
JWT_EXPIRES_IN=24h

# OAuth2 (para Día 12)
GOOGLE_CLIENT_ID=414449536056-8n6ka9f3cmgnv2eum1to8hgg7v73501i.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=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
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/external/callback
```

**wlsb-core/.env**
```env
NODE_ENV=development
PORT=3001

MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_DATABASE=wlsb_core
MYSQL_USER=wlsb_user
MYSQL_PASSWORD=your_password

REDIS_HOST=localhost
REDIS_PORT=6379

JWT_SECRET=your-super-secret-jwt-key-change-in-production
```

### 3. Ejecutar migraciones

```powershell
cd wlsb-core
npm run migrate:dev
```

Esto ejecutará:
- ✅ Migration 001: Initial schema (users, wallets, events, etc.)
- ✅ Migration 002: Add odds table
- ✅ Migration 003: Add event_filters
- ✅ Migration 005: **Add password column to users** (NUEVA)

### 4. Ejecutar seeders

```powershell
cd wlsb-core
npm run seed:dev
```

Esto creará:
- ✅ `apostador1@test.com` (bettor, sin password)
- ✅ `apostador2@test.com` (bettor, sin password)
- ✅ `fiscal@wlsb.com` (fiscal, password: `fiscal123`)
- ✅ `admin@wlsb.com` (admin, password: `admin123`)
- ✅ 4 eventos con odds
- ✅ Event filters

### 5. Iniciar servicios

**Terminal 1: Core**
```powershell
cd wlsb-core
npm run dev
```

**Terminal 2: Web API**
```powershell
cd wlsb-web-api/web-api
npm run dev
```

**Terminal 3: Redis** (si no está corriendo)
```powershell
redis-server
```

## 🧪 Testing

### Ejecutar script de pruebas automatizado

```powershell
.\test-fiscal-login.ps1
```

Este script ejecuta 7 tests:
1. ✅ Login fiscal válido
2. ✅ Login admin válido
3. ✅ Password inválido (debe fallar con 401)
4. ✅ Usuario inexistente (debe fallar con 401)
5. ✅ Verificar JWT con `/auth/me`
6. ✅ Campos faltantes (debe fallar con 400)
7. ✅ Login de bettor (debe fallar con 403)

### Tests manuales con curl

**Login fiscal:**
```bash
curl -X POST http://localhost:3000/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "fiscal@wlsb.com",
    "password": "fiscal123"
  }'
```

**Response esperado:**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "userId": "uuid-here",
    "email": "fiscal@wlsb.com",
    "role": "fiscal"
  },
  "expiresIn": "24h"
}
```

**Verificar token:**
```bash
curl -X GET http://localhost:3000/auth/me \
  -H "Authorization: Bearer <token>"
```

**Login admin:**
```bash
curl -X POST http://localhost:3000/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@wlsb.com",
    "password": "admin123"
  }'
```

### Tests de casos de error

**Password incorrecto:**
```bash
curl -X POST http://localhost:3000/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "fiscal@wlsb.com",
    "password": "wrongpassword"
  }'
# Esperado: 401 Unauthorized
```

**Usuario inexistente:**
```bash
curl -X POST http://localhost:3000/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "nobody@wlsb.com",
    "password": "anypassword"
  }'
# Esperado: 401 Unauthorized
```

**Intentar login de bettor (no tiene password):**
```bash
curl -X POST http://localhost:3000/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "apostador1@test.com",
    "password": "anypassword"
  }'
# Esperado: 401 Unauthorized
```

## 📁 Archivos Creados/Modificados

### Web API
- ✅ `src/middlewares/authenticate.ts` (ya existía, revisado)
- ✅ `src/routes/auth.ts` (agregado endpoint `/auth/fiscal/login`)
- ✅ `src/types/auth.types.ts` (agregados tipos de fiscal login)
- ✅ `.env.example` (agregada config OAuth2 para Día 12)

### Core
- ✅ `src/models/User.ts` (campo `password`, métodos bcrypt)
- ✅ `src/routes/internal.ts` (endpoint `/internal/users/validate`)
- ✅ `src/repositories/UserRepository.ts` (soporte para campo password)
- ✅ `src/migrations/005-add-user-password.ts` (NUEVO)
- ✅ `src/migrations/run.ts` (incluye migration 005)
- ✅ `src/seeders/seed.ts` (passwords hasheados para fiscal/admin)
- ✅ `package.json` (dependencias: `bcrypt`, `@types/bcrypt`)

### Tests
- ✅ `test-fiscal-login.ps1` (script de pruebas automatizado)

## 🔐 Seguridad

### Password Hashing
- Passwords hasheados con **bcrypt** (10 salt rounds)
- Nunca se almacenan passwords en texto plano
- Comparación segura con `bcrypt.compare()`

### JWT
- Tokens firmados con `JWT_SECRET`
- Incluyen: `userId`, `email`, `role`
- Expiración: 24 horas
- Sesiones almacenadas en Redis con mismo TTL

### Validación
- Email format validado con regex
- Passwords requeridos (no vacíos)
- Solo roles `fiscal` y `admin` permitidos en este endpoint
- Anti-replay: sesiones verificadas en Redis

### Rate Limiting
- Endpoint protegido con `authRateLimit`
- Máximo 10 intentos por minuto por IP
- Previene ataques de fuerza bruta

## 📊 Flujo de Autenticación

```
┌─────────────┐      POST /auth/fiscal/login       ┌──────────────┐
│   Client    │ ───────────────────────────────────>│   Web API    │
│  (Postman)  │      { email, password }            │              │
└─────────────┘                                      └──────┬───────┘
                                                            │
                                                            │ JWS signed
                                                            │ request
                                                            ▼
                                              ┌─────────────────────────┐
                                              │  Core API               │
                                              │  /internal/users/validate│
                                              │                         │
                                              │  1. Find user by email  │
                                              │  2. Verify password     │
                                              │     (bcrypt.compare)    │
                                              │  3. Return user data    │
                                              └────────────┬────────────┘
                                                           │
                                                           │ { userId, email, role }
                                                           ▼
                                              ┌────────────────────────┐
                                              │  Web API               │
                                              │                        │
                                              │  1. Generate JWT       │
                                              │  2. Save session (Redis)│
                                              │  3. Return token       │
                                              └────────────┬───────────┘
                                                           │
                                                           │ { success, token, user }
┌─────────────┐                                           │
│   Client    │ <─────────────────────────────────────────┘
└─────────────┘
```

## 🎯 Próximos Pasos (Día 12)

- [ ] OAuth2 Integration con Google (real)
- [ ] Endpoint `GET /auth/google/login`
- [ ] Callback completo con exchange de código
- [ ] Crear usuarios automáticamente con `external_id`
- [ ] Tests E2E del flujo OAuth2

## ✅ Checklist de Día 11

- [x] Middleware `authenticate` revisado y funcionando
- [x] Endpoint `/auth/fiscal/login` implementado
- [x] Tipos actualizados en `auth.types.ts`
- [x] Endpoint `/internal/users/validate` en Core
- [x] Modelo User con campo `password` y métodos bcrypt
- [x] Migración 005 para agregar columna password
- [x] Seeder actualizado con passwords hasheados
- [x] Variables de entorno actualizadas
- [x] Script de tests automatizado
- [x] Documentación completa

## 🐛 Troubleshooting

### Error: "bcrypt binding not found"
```powershell
cd wlsb-core
npm rebuild bcrypt
```

### Error: "Cannot find module 'bcrypt'"
```powershell
cd wlsb-core
npm install bcrypt --save
npm install @types/bcrypt --save-dev
```

### Error: "Migration 005 already applied"
Es normal, la migración detecta si la columna ya existe y la skipea.

### Error: "User not found" después del seeder
Verificar que el seeder corrió exitosamente:
```powershell
cd wlsb-core
npm run seed:dev
```

### Error de conexión a Core
Verificar que Core está corriendo en `http://localhost:3001`:
```powershell
curl http://localhost:3001/health
```

## 📝 Notas

- Los usuarios apostadores (`bettor`) NO tienen password, solo se autentican vía OAuth2 (Día 12)
- Los passwords se almacenan hasheados con bcrypt (10 rounds)
- Las sesiones se guardan en Redis con TTL de 24 horas
- El middleware `authenticate` renueva automáticamente el TTL al acceder
- El endpoint `/auth/fiscal/login` rechaza usuarios con rol `bettor`

---

**Día 11 Completado ✅**

Esperando confirmación para proceder con Día 12 (OAuth2 Integration).
