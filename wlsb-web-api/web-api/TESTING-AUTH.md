# 🔐 Testing Auth Endpoints - Día 2

## Requisitos previos
- Redis corriendo
- Web API corriendo (`npm run dev`)

## 1️⃣ OAuth2 Mock - Login

### Usando PowerShell:
```powershell
$body = @{
    code = "test-auth-code-123"
} | ConvertTo-Json

Invoke-WebRequest -Uri http://localhost:3000/auth/external/callback `
    -Method POST `
    -ContentType "application/json" `
    -Body $body | Select-Object -Expand Content
```

### Usando curl (si tienes curl real, no el alias de PowerShell):
```bash
curl -X POST http://localhost:3000/auth/external/callback \
  -H "Content-Type: application/json" \
  -d '{"code":"test-auth-code-123"}'
```

### Response esperado:
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "userId": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user_test-auth-code-123@example.com",
    "role": "bettor"
  },
  "expiresIn": "24h"
}
```

**IMPORTANTE**: Guarda el `token` para los siguientes tests.

---

## 2️⃣ Obtener info del usuario autenticado

### PowerShell:
```powershell
$token = "TU_TOKEN_AQUI"  # Reemplaza con el token del paso anterior

Invoke-WebRequest -Uri http://localhost:3000/auth/me `
    -Headers @{Authorization="Bearer $token"} | Select-Object -Expand Content
```

### Response esperado:
```json
{
  "success": true,
  "user": {
    "userId": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user_test-auth-code-123@example.com",
    "role": "bettor",
    "sessionCreatedAt": "2025-11-01T13:30:00.000Z"
  },
  "timestamp": "2025-11-01T13:35:00.000Z"
}
```

---

## 3️⃣ Logout

### PowerShell:
```powershell
$token = "TU_TOKEN_AQUI"

Invoke-WebRequest -Uri http://localhost:3000/auth/logout `
    -Method POST `
    -Headers @{Authorization="Bearer $token"} | Select-Object -Expand Content
```

### Response esperado:
```json
{
  "success": true,
  "message": "Logged out successfully",
  "timestamp": "2025-11-01T13:40:00.000Z"
}
```

---

## 4️⃣ Verificar que la sesión se eliminó

Intenta acceder a `/auth/me` con el mismo token después del logout:

```powershell
$token = "TU_TOKEN_AQUI"

Invoke-WebRequest -Uri http://localhost:3000/auth/me `
    -Headers @{Authorization="Bearer $token"}
```

### Response esperado (error):
```json
{
  "success": false,
  "error": "Session expired",
  "message": "Please login again",
  "timestamp": "2025-11-01T13:41:00.000Z"
}
```

---

## 5️⃣ Verificar sesión en Redis

Puedes verificar que la sesión se guarda en Redis:

```bash
# Conectar a Redis
redis-cli

# Ver todas las keys de sesiones
KEYS session:*

# Ver el contenido de una sesión específica
GET session:550e8400-e29b-41d4-a716-446655440000

# Ver TTL de una sesión
TTL session:550e8400-e29b-41d4-a716-446655440000
```

---

## 6️⃣ Probar endpoint protegido (ejemplo futuro)

Cuando tengamos endpoints protegidos, se usarán así:

```powershell
$token = "TU_TOKEN_AQUI"

# Ejemplo: GET /events con autenticación (opcional por ahora)
Invoke-WebRequest -Uri http://localhost:3000/events `
    -Headers @{Authorization="Bearer $token"} | Select-Object -Expand Content
```

---

## ❌ Casos de error a probar

### Sin token:
```powershell
Invoke-WebRequest -Uri http://localhost:3000/auth/me
# Error 401: No authorization header provided
```

### Token inválido:
```powershell
Invoke-WebRequest -Uri http://localhost:3000/auth/me `
    -Headers @{Authorization="Bearer token-invalido"}
# Error 401: Invalid or expired token
```

### Sin "Bearer" prefix:
```powershell
Invoke-WebRequest -Uri http://localhost:3000/auth/me `
    -Headers @{Authorization="TU_TOKEN"}
# Error 401: Invalid authorization header format
```

---

## 📊 Logs esperados en la consola del servidor

Cuando hagas login:
```json
{"type":"auth","action":"oauth2_login","userId":"...","email":"...","provider":"mock","requestId":"...","timestamp":"..."}
{"type":"session","action":"created","userId":"...","timestamp":"..."}
```

Cuando accedas a un endpoint protegido:
```json
{"type":"auth","action":"authenticated","userId":"...","role":"bettor","requestId":"...","timestamp":"..."}
```

Cuando hagas logout:
```json
{"type":"session","action":"deleted","userId":"...","timestamp":"..."}
```

---

## ✅ Checklist Día 2

- [ ] OAuth2 mock funciona (POST /auth/external/callback)
- [ ] JWT se genera correctamente
- [ ] Sesión se guarda en Redis
- [ ] GET /auth/me funciona con token válido
- [ ] Logout funciona y elimina sesión
- [ ] Middleware authenticate rechaza tokens inválidos
- [ ] TTL de sesiones se renueva en cada request

---

## 🔍 Debugging

Si algo no funciona:

1. **Verificar Redis:**
   ```bash
   redis-cli ping
   # Debe responder: PONG
   ```

2. **Ver logs del servidor:**
   Los logs estructurados en JSON te mostrarán qué está pasando

3. **Ver token decodificado:**
   Usa https://jwt.io para decodificar el token y ver su contenido

4. **Verificar variables de entorno:**
   ```powershell
   cat .env
   # JWT_SECRET debe estar configurado
   ```
