# 🎯 WLSB - Colección Completa de Postman

## 📦 Archivos

- **`WLSB_Complete_Collection.json`** - Colección exhaustiva con TODOS los endpoints
- **`WLSB_API_Collection.json`** - Colección original (legacy)

## 🚀 Quick Start

### 1. Importar en Postman

```bash
# Opción A: Desde Postman
1. File → Import
2. Seleccionar WLSB_Complete_Collection.json
3. ✅ Listo!

# Opción B: Desde línea de comando (newman)
npm install -g newman
newman run WLSB_Complete_Collection.json
```

### 2. Configurar Variables

Las variables ya están pre-configuradas, pero puedes ajustarlas:

| Variable | Valor por Defecto | Descripción |
|----------|-------------------|-------------|
| `baseUrl` | `http://localhost` | URL de Nginx (load balancer) |
| `coreUrl` | `http://localhost:3001` | Core API (interno) |
| `paymentUrl` | `http://localhost:3005` | Payment Service |
| `lsoAdapterUrl` | `http://localhost:3003` | LSO Adapter |
| `lsoGeneratorUrl` | `http://localhost:3004` | LSO Generator |
| `notificationUrl` | `http://localhost:3002` | Notification Service |
| `email` | `test@example.com` | Email para testing |

**⚠️ Nota:** Las variables `accessToken`, `fiscalToken`, `userId`, `eventId`, `betId` se auto-completan al ejecutar los requests.

### 3. Autenticarse

#### Opción A: Login Fiscal (Recomendado para testing)

```json
POST /api/v1/auth/fiscal/login
{
  "email": "fiscal@wlsb.com",
  "password": "fiscal_password_123"
}
```

**Usuarios disponibles:**
- `fiscal@wlsb.com` / `fiscal_password_123` (role: fiscal)
- `admin@wlsb.com` / `admin_password_456` (role: admin)

#### Opción B: OAuth (Bettor)

1. Ejecutar `Google OAuth - Login URL`
2. Autenticar en Google
3. Ejecutar `OAuth Callback` con el `code` recibido

### 4. Flujo de Pruebas Típico

```
📝 FLUJO COMPLETO DE TESTING:

1️⃣ AUTENTICACIÓN
   └─ Fiscal Login → Guarda fiscalToken

2️⃣ LISTAR EVENTOS
   └─ List Events → Guarda eventId automáticamente

3️⃣ BETTOR WORKFLOW (cambiar a OAuth token)
   ├─ Get Balance → Ver saldo actual
   ├─ Generate Mock Payment Token → Obtener token de pago
   ├─ Load Wallet → Cargar dinero
   └─ Place Bet → Realizar apuesta

4️⃣ FISCAL OPERATIONS
   ├─ Set Event Result → Establecer resultado
   ├─ Get/Create/Update Filters → Gestionar filtros
   └─ Generate Weekly Report → Reporte semanal

5️⃣ HEALTH CHECKS
   └─ Verificar todos los servicios
```

## 📂 Estructura de la Colección

### 🔐 1. Authentication (6 requests)
- Google OAuth Login URL
- OAuth Callback (POST/GET)
- Fiscal Login ⭐
- Get Current User (Me)
- Logout

### 💰 2. Wallet (3 requests)
- Get Wallet (Full Info)
- Get Balance (Optimized - REQ5) ⭐
- Load Wallet (REQ2) ⭐

### 🎰 3. Bets (1 request)
- Place Bet (REQ4) ⭐

### 📅 4. Events (2 requests)
- List Events (REQ5 + REQ7) ⭐
- SSE Stream - Odds Updates (REQ13) ⭐

### ⚖️ 5. Fiscal Operations (7 requests)
- Set Event Result (REQ8) ⭐
- Get Filters
- Create Filter (REQ7) ⭐
- Update Filter
- Delete Filter
- Generate Weekly Report (REQ9) ⭐

### 🏥 6. Health & Monitoring (8 requests)
- Web API Health/Ready
- Core API Health/Metrics
- Notification Service Health
- Payment Service Health
- LSO Adapter Health
- LSO Generator Health

### 🧪 7. Dev & Testing (3 requests)
- Generate Mock Payment Token ⭐
- Dev Info
- JWKS Public Keys

### 🔌 8. LSO Integration (5 requests)
- LSO Adapter Health/Stats
- LSO Generator Health/Generate/Update

### 🔧 9. Core Internal API (8 requests)
- Internal endpoints (no expuestos públicamente)

### 💳 10. Payment Service (2 requests)
- Payment Health/Process

**Total: 45 requests** ✅

## 🎯 Casos de Uso por Requerimiento

### REQ1: Autenticación
```
✅ OAuth2 Callback (Bettor)
✅ Fiscal Login
```

### REQ2: Carga de Wallet
```
✅ Generate Mock Payment Token
✅ Load Wallet
```

### REQ3: Consulta de Saldo Optimizada
```
✅ Get Balance (con caché Redis)
```

### REQ4: Realizar Apuestas
```
✅ Place Bet
```

### REQ5: Listar Eventos
```
✅ List Events (con filtros)
```

### REQ6: Odds en Tiempo Real
```
✅ SSE Stream - Odds Updates
⚠️  Nota: Postman no soporta SSE bien, usar curl o navegador
```

### REQ7: Gestión de Filtros
```
✅ Get/Create/Update/Delete Filters
```

### REQ8: Establecer Resultados
```
✅ Set Event Result
```

### REQ9: Reportes Semanales
```
✅ Generate Weekly Report
```

### REQ10: Notificaciones Slack
```
✅ Automático al ejecutar Set Event Result o Generate Weekly Report
```

### REQ11: Integración LSO
```
✅ LSO Adapter endpoints
✅ LSO Generator endpoints
```

## 🧪 Testing con Newman (CLI)

### Instalar Newman

```bash
npm install -g newman
```

### Ejecutar colección completa

```bash
newman run WLSB_Complete_Collection.json
```

### Ejecutar con environment

```bash
# Crear environment file (opcional)
cat > environment.json << EOF
{
  "name": "Local",
  "values": [
    {"key": "baseUrl", "value": "http://localhost"},
    {"key": "email", "value": "test@example.com"}
  ]
}
EOF

# Ejecutar
newman run WLSB_Complete_Collection.json \
  --environment environment.json \
  --reporters cli,json
```

### Ejecutar solo una carpeta

```bash
newman run WLSB_Complete_Collection.json \
  --folder "1. Authentication"
```

## 📊 Scripts de Testing Automático

Cada request incluye scripts de testing que:

### Pre-request Scripts
- Auto-generan valores necesarios (ej: payment tokens)
- Configuran headers dinámicamente
- Preparan datos para el request

### Test Scripts
- Validan status codes
- Verifican estructura de respuesta
- Guardan variables automáticamente (tokens, IDs)
- Muestran logs útiles en consola

**Ejemplo:**
```javascript
// Fiscal Login - Test Script
if (pm.response.code === 200) {
    const response = pm.response.json();
    pm.collectionVariables.set('fiscalToken', response.token);
    console.log('✅ Token fiscal guardado');
    console.log('👤 Role:', response.role);
}
```

## 🔍 Tips y Trucos

### 1. Testing SSE (Server-Sent Events)

Postman no soporta SSE bien. Usar curl:

```bash
# Con token
curl -N -H "Authorization: Bearer $TOKEN" \
  http://localhost/api/v1/events/stream

# Sin auth (si está disponible)
curl -N http://localhost/api/v1/events/stream
```

### 2. Debugging

Activar Postman Console:
```
View → Show Postman Console
```

Todos los requests tienen logs útiles:
```
✅ Token guardado
👤 User: user@example.com
📊 Profit: 7400
🎫 Mock token: tok_test_1732394567890
```

### 3. Variables Dinámicas

La colección usa variables dinámicas que se auto-completan:

```javascript
// List Events guarda automáticamente el primer eventId
pm.collectionVariables.set('eventId', res[0].eventId);

// Place Bet guarda el betId
pm.collectionVariables.set('betId', res.betId);
```

### 4. Testing en Batch

Usar el Collection Runner:

```
1. Click derecho en la colección
2. "Run collection"
3. Seleccionar requests a ejecutar
4. ✅ Run
```

### 5. Mock de Pagos

Para testing rápido sin Stripe real:

```json
POST /api/v1/dev/payment/mock-token
{
  "cardNumber": "4242424242424242",  // ✅ Success
  "cvv": "123",
  "expMonth": "12",
  "expYear": "2026"
}

// Otras tarjetas de test:
// "4000000000000002" → ❌ Decline
// "4000000000009995" → ❌ Insufficient funds
```

## 🐛 Troubleshooting

### Error: "Invalid JWT"
```
Solución: Re-autenticarse
→ Ejecutar "Fiscal Login" o "OAuth Callback"
```

### Error: "Service Unavailable"
```
Verificar que todos los servicios estén corriendo:
→ docker ps
→ Ejecutar health checks
```

### Error: "Event not found"
```
1. Ejecutar "List Events"
2. Verificar que eventId se guardó
3. Variables → Verificar {{eventId}}
```

### Error: "Insufficient balance"
```
1. Ejecutar "Get Balance"
2. Si balance = 0:
   → "Generate Mock Payment Token"
   → "Load Wallet"
```

## 📝 Notas Importantes

### Autenticación
- **Bettor**: Usa `{{accessToken}}` (OAuth)
- **Fiscal/Admin**: Usa `{{fiscalToken}}` (JWT interno)
- Los requests fiscal requieren cambiar header manualmente o usar `{{fiscalToken}}`

### Rate Limiting
Algunos endpoints tienen rate limiting:
- `/wallet/load`: 10 requests/min
- `/bets`: 50 requests/min
- `/auth/*`: 20 requests/min

### Environments
Puedes crear environments para diferentes entornos:
- Local: `http://localhost`
- Staging: `https://staging.wlsb.com`
- Production: `https://api.wlsb.com`

## 🎉 ¡Listo!

Tienes **45 endpoints** documentados y listos para probar.

**Flujo recomendado para demo:**
1. ✅ Fiscal Login
2. ✅ List Events (guarda eventId)
3. ✅ Place Bet
4. ✅ Set Event Result
5. ✅ Generate Weekly Report
6. ✅ Verificar Health Checks

---

**Dev Team 3** - Obligatorio 315078-289379-283558  
👥 Integrantes: 315078 | 289379 | 283558
