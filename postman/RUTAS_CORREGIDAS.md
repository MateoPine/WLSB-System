# 🚨 RUTAS CORREGIDAS - IMPORTANTE

## ⚠️ **PROBLEMA IDENTIFICADO Y SOLUCIONADO**

La colección de Postman original tenía rutas **INCORRECTAS** con el prefijo `/api/v1/` que **NO EXISTE** en el Web API.

### ❌ URLs Incorrectas (antes):
```
http://localhost/api/v1/auth/google/login    ← 404 Not Found
http://localhost/api/v1/events                ← 404 Not Found
http://localhost/api/v1/wallet/load           ← 404 Not Found
```

### ✅ URLs Correctas (ahora):
```
http://localhost/auth/google/login            ← ✅ Funciona
http://localhost/events                       ← ✅ Funciona
http://localhost/wallet/load                  ← ✅ Funciona
```

## 📋 Rutas Correctas por Servicio

### 🌐 Web API (nginx:80) - **SIN /api/v1/ prefix**

```
Auth:
  GET  /auth/google/login
  GET  /auth/external/callback
  POST /auth/external/callback
  POST /auth/fiscal/login
  GET  /auth/me
  POST /auth/logout

Events:
  GET  /events
  GET  /events/stream (SSE)

Bets:
  POST /bets

Wallet:
  GET  /wallet
  GET  /wallet/balance/:email
  POST /wallet/load

Health:
  GET  /health
  GET  /ready

Dev (solo desarrollo):
  POST /dev/payment/mock-token
  GET  /dev/info

Security:
  GET  /.well-known/jwks.json
```

### 🔧 Core API (3001) - **CON /api/v1/ prefix**

```
Internal (no expuesto):
  POST /api/v1/internal/bets
  GET  /api/v1/internal/wallet/:email
  POST /api/v1/internal/wallet/load
  GET  /api/v1/internal/events
  POST /api/v1/internal/users
  POST /api/v1/internal/users/validate
  GET  /api/v1/internal/filters
  POST /api/v1/internal/filters
  PUT  /api/v1/internal/filters/:id
  DELETE /api/v1/internal/filters/:id
  POST /api/v1/internal/events/result
  GET  /api/v1/internal/reports/weekly
  GET  /api/v1/internal/metrics

Health:
  GET  /api/v1/health
  GET  /api/v1/ready
  GET  /api/v1/metrics
```

### 💳 Payment Service (3005)

```
GET  /api/v1/health
POST /api/v1/charge
```

### 📢 Notification Service (3002)

```
GET  /api/v1/health
```

### 🔌 LSO Adapter (3003)

```
GET  /api/v1/health
GET  /api/v1/stats
```

### 🤖 LSO Generator (3004)

```
GET  /api/v1/health
POST /api/v1/generate
POST /api/v1/update-odds
```

## 🔄 ¿Qué se corrigió?

### Archivo actualizado:
- ✅ `WLSB_Complete_Collection.json` - Todas las URLs corregidas (sin `/api/v1/`)

### Cambios aplicados:
```bash
# Se eliminó el prefijo /api/v1/ de TODAS las rutas del Web API
/api/v1/auth/google/login  →  /auth/google/login
/api/v1/events             →  /events
/api/v1/wallet/load        →  /wallet/load
/api/v1/bets               →  /bets
# etc...
```

## 🚀 Cómo usar la colección corregida:

### 1. Re-importar en Postman

```
1. Eliminar la colección anterior (si existe)
2. File → Import
3. Seleccionar: postman/WLSB_Complete_Collection.json
4. ✅ Ahora todas las rutas funcionarán
```

### 2. Test rápido:

```bash
# Debería funcionar ahora:
curl http://localhost/auth/fiscal/login \
  -H "Content-Type: application/json" \
  -d '{"email":"fiscal@wlsb.com","password":"fiscal_password_123"}'

# Debería dar 200 OK (no 404)
```

### 3. Verificar servicios:

```bash
# Web API (sin /api/v1/)
curl http://localhost/health

# Core API (con /api/v1/)
curl http://localhost:3001/api/v1/health

# Otros servicios
curl http://localhost:3002/api/v1/health  # Notifications
curl http://localhost:3003/api/v1/health  # LSO Adapter
curl http://localhost:3004/api/v1/health  # LSO Generator
curl http://localhost:3005/api/v1/health  # Payment
```

## 🎯 Ejemplos de Uso Correcto

### Login Fiscal:
```bash
POST http://localhost/auth/fiscal/login
Body: {"email":"fiscal@wlsb.com","password":"fiscal_password_123"}
```

### Listar Eventos:
```bash
GET http://localhost/events?status=upcoming
```

### Cargar Wallet:
```bash
# 1. Obtener token de pago
POST http://localhost/dev/payment/mock-token
Body: {"cardNumber":"4242424242424242","cvv":"123","expMonth":"12","expYear":"2026"}

# 2. Cargar wallet
POST http://localhost/wallet/load
Headers: Authorization: Bearer <token>
Body: {"token":"tok_test_...","amount":100}
```

### Realizar Apuesta:
```bash
POST http://localhost/bets
Headers: Authorization: Bearer <token>
Body: {"eventId":"evt_123","option":"home","amount":50}
```

### Establecer Resultado (Fiscal):
```bash
POST http://localhost/events/result
Headers: Authorization: Bearer <fiscal_token>
Body: {"eventId":"evt_123","localGoals":2,"visitorGoals":1}
```

## 📝 Notas Importantes

### ⚠️ Diferencia entre Web API y Core API:

```
Web API (puerto 80, acceso público):
  - NO usa /api/v1/ prefix
  - Rutas directas: /auth/*, /events, /bets, etc.
  - Expuesto a través de Nginx

Core API (puerto 3001, interno):
  - SÍ usa /api/v1/ prefix
  - Rutas: /api/v1/internal/*, /api/v1/health
  - Solo accesible internamente (desde Web API)
```

### 🔍 Cómo detectar el problema:

Si ves un error 404 con este mensaje:
```json
{
  "success": false,
  "error": "Endpoint not found",
  "path": "/api/v1/auth/google/login"
}
```

**Solución**: Quitar `/api/v1/` de la URL.

## ✅ Verificación Final

Todos estos endpoints deberían funcionar ahora:

```bash
# ✅ Auth
curl http://localhost/auth/fiscal/login -X POST \
  -H "Content-Type: application/json" \
  -d '{"email":"fiscal@wlsb.com","password":"fiscal_password_123"}'

# ✅ Events
curl http://localhost/events

# ✅ Health
curl http://localhost/health

# ✅ Dev
curl http://localhost/dev/info
```

---

**Última actualización:** 23 de noviembre de 2025  
**Estado:** ✅ Colección corregida y funcionando  
**Dev Team 3** - 315078 | 289379 | 283558
