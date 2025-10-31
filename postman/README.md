# Postman Collection - WLSB API

Colección completa de Postman para probar todos los endpoints del sistema WLSB.

## 📦 Archivos

- **WLSB_API_Collection.json**: Collection completa con todos los endpoints
- **WLSB_Environment_Dev.json**: Variables de entorno para desarrollo local
- **WLSB_Environment_Prod.json**: Variables de entorno para producción

## 🚀 Quick Start

### 1. Importar en Postman

1. Abrir Postman
2. Click en **Import** (esquina superior izquierda)
3. Arrastrar los 3 archivos JSON o usar "Choose Files"
4. Click **Import**

### 2. Seleccionar Environment

En la esquina superior derecha de Postman, seleccionar:
- **WLSB Development** para desarrollo local
- **WLSB Production** para producción

### 3. Ejecutar Requests

Los requests están organizados en carpetas:

```
WLSB API
├── Authentication
│   ├── OAuth2 Callback (Bettor)
│   └── Fiscal Login (JWT)
├── Wallet
│   ├── Load Wallet
│   └── Get Balance
├── Bets
│   └── Place Bet
├── Events
│   ├── List Events
│   └── SSE Stream (Events)
├── Fiscal/Admin
│   ├── Set Event Result (Fiscal)
│   ├── Update Filters (Fiscal/Admin)
│   └── Generate Weekly Report (Admin)
└── Health Checks
    ├── Web API Health
    ├── Core Health
    └── Notification Health
```

## 🔐 Autenticación

### Para Apostadores (Bettors)

1. Ejecutar: **Authentication → OAuth2 Callback (Bettor)**
2. El `accessToken` se guarda automáticamente en el environment
3. Los siguientes requests usan este token automáticamente

**Body ejemplo:**
```json
{
  "code": "oauth_code_from_provider",
  "state": "random_state_value"
}
```

### Para Fiscales

1. Ejecutar: **Authentication → Fiscal Login (JWT)**
2. El `fiscalToken` se guarda automáticamente
3. Cambiar el auth header manualmente si es necesario

**Body ejemplo:**
```json
{
  "email": "fiscal@wlsb.com",
  "password": "fiscal123"
}
```

## 💰 Flujo Completo de Apuesta

### Paso 1: Autenticar
```
POST /auth/external/callback
```
→ Guarda `accessToken`

### Paso 2: Cargar Dinero
```
POST /wallet/load
{
  "token": "tok_xxx",
  "amount": 100
}
```
→ Usa `accessToken` automáticamente

### Paso 3: Ver Saldo
```
GET /wallet/balance/:email
```
→ Verifica que el dinero se cargó

### Paso 4: Listar Eventos
```
GET /events?status=upcoming
```
→ Obtiene eventos disponibles

### Paso 5: Realizar Apuesta
```
POST /bets
{
  "eventId": "evt_123",
  "option": "home",
  "amount": 50
}
```
→ Apuesta colocada

## 🧪 Testing Automático

Cada request incluye **Tests** automáticos que:

✅ Verifican el status code
✅ Validan el schema de respuesta
✅ Guardan variables automáticamente (tokens, IDs, etc.)
✅ Muestran logs útiles en la consola

**Ver tests:** Click en el request → Tab "Tests"

## 📊 Pre-request Scripts

Algunos requests tienen scripts que se ejecutan **antes** del request:

### Generate Payment Token (Dev)
En `Load Wallet`, genera automáticamente un `paymentToken` mock:

```javascript
// Pre-request Script de "Load Wallet"
if (pm.environment.get("baseUrl").includes("localhost")) {
  pm.environment.set("paymentToken", "tok_mock_" + Date.now());
}
```

## 🌍 Variables de Environment

### Development (localhost)

| Variable | Valor | Descripción |
|----------|-------|-------------|
| baseUrl | http://localhost | URL base del sistema |
| webApiUrl | http://localhost:3000 | Web API |
| coreUrl | http://localhost:3001 | Core Service |
| notificationUrl | http://localhost:3002 | Notification Service |
| accessToken | (auto) | JWT del apostador |
| fiscalToken | (auto) | JWT del fiscal |
| email | test@example.com | Email de prueba |

### Production

| Variable | Valor | Descripción |
|----------|-------|-------------|
| baseUrl | https://api.wlsb.com | URL pública |
| webApiUrl | https://api.wlsb.com | Gateway público |
| accessToken | (auto) | JWT del apostador |
| fiscalToken | (auto) | JWT del fiscal |

## 🔧 Configuración Avanzada

### Rate Limiting

Si recibes `429 Too Many Requests`, espera 60 segundos o:

1. Ir a **Settings** → **General**
2. Reducir **Delay between requests** a 1000ms

### SSL Certificate Errors

Si hay errores de certificado en producción:

1. **Settings** → **General**
2. Desactivar temporalmente **SSL certificate verification**
   ⚠️ Solo para testing, nunca en producción real

### Timeout

Cambiar timeout para requests largos (ej: SSE):

1. **Settings** → **General**
2. Aumentar **Request timeout in ms** a 60000 (1 minuto)

## 📝 Ejemplos de Uso

### Cargar $100 y Apostar $50

```bash
# 1. Autenticar
POST /auth/external/callback
{
  "code": "abc123",
  "state": "xyz"
}
# → accessToken: "eyJhbGc..."

# 2. Cargar dinero
POST /wallet/load
Authorization: Bearer eyJhbGc...
{
  "token": "tok_mock_1234567890",
  "amount": 100
}
# → newBalance: 100.00

# 3. Apostar
POST /bets
Authorization: Bearer eyJhbGc...
{
  "eventId": "evt_123",
  "option": "home",
  "amount": 50
}
# → betId: "bet_456"
# → newBalance: 50.00
```

### Fiscal: Establecer Resultado

```bash
# 1. Login como fiscal
POST /auth/fiscal/login
{
  "email": "fiscal@wlsb.com",
  "password": "fiscal123"
}
# → fiscalToken: "eyJhbGc..."

# 2. Establecer resultado
POST /internal/events/result
Authorization: Bearer eyJhbGc...
{
  "eventId": "evt_123",
  "localGoals": 2,
  "visitorGoals": 1
}
# → profit: 7400.00
# → profitMargin: 16.23
# → Notificación enviada a Slack
```

## 🐛 Troubleshooting

### Error: "Missing required environment variable"

**Solución:**
1. Verificar que seleccionaste el environment correcto
2. Ir a **Environments** y verificar que las variables estén definidas

### Error: "Token expired"

**Solución:**
1. Ejecutar nuevamente el request de autenticación
2. El nuevo token se guardará automáticamente

### Error: "ECONNREFUSED"

**Solución:**
1. Verificar que los servicios estén corriendo: `docker-compose ps`
2. Verificar las URLs en el environment

### Tests fallan pero el request es exitoso

**Solución:**
1. Ir al tab **Tests** del request
2. Verificar que el formato de respuesta coincida con el esperado
3. Ajustar los tests si el API cambió

## 📚 Documentación Adicional

- **Arquitectura completa**: Ver `wlsb_architecture[1].md` en la raíz del proyecto
- **Notification Service**: Ver `notification-service/README.md`
- **Postman Docs**: https://learning.postman.com/docs/getting-started/introduction/

## 🤝 Contribución

Desarrollado por **Dev 3** - Sprint 1 (Obligatorio 315078-289379-283558)

**Última actualización:** Octubre 31, 2025

## 📄 Licencia

MIT
