# Payment Service - Mock Payment Gateway

Servicio independiente que maneja tokenización y procesamiento de pagos mock.

## 🎯 Propósito

Extraer la lógica de pagos desde Web API y Core hacia un microservicio independiente para mejorar la separación de responsabilidades y facilitar el escalamiento.

## 🏗️ Arquitectura

```
Web API (3000)  →  Payment Service (3005)
                          ↓
Core (3001)     →  Payment Service (3005)
                          ↓
                    Redis (6379)
```

## 📍 Endpoints

### POST /payment/token
Genera un token de pago desde datos de tarjeta.

**Request:**
```json
{
  "cardNumber": "4111111111111111",
  "expiryMonth": 12,
  "expiryYear": 2026,
  "cvv": "123"
}
```

**Response:**
```json
{
  "success": true,
  "token": "tok_mock_1763040846582_vzmu55",
  "cardLast4": "1111",
  "brand": "Visa",
  "expiresAt": "2025-11-13T14:40:46.582Z",
  "createdAt": "2025-11-13T13:40:46.582Z"
}
```

### POST /payment/charge
Procesa un cargo usando un token previamente generado.

**Request:**
```json
{
  "userId": "user_123",
  "amount": 50.00,
  "token": "tok_mock_1763040846582_vzmu55"
}
```

**Response:**
```json
{
  "success": true,
  "transactionId": "ch_mock_1763040850123_user_123",
  "last4": "1111",
  "brand": "Visa"
}
```

### GET /payment/health
Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "service": "payment-service",
  "redis": "connected",
  "timestamp": "2025-11-13T13:40:50.123Z"
}
```

## 🔑 Características

- **Token de un solo uso**: Los tokens se eliminan de Redis después del primer cargo exitoso
- **Expiración de tokens**: TTL de 1 hora (3600 segundos)
- **Simulación de latencia**: 100-500ms para simular procesamiento real
- **Tasa de falla aleatoria**: 5% de probabilidad de rechazo (simula pasarelas reales)
- **Detección automática de marca**: Visa, Mastercard, Amex, Discover

## 🧪 Testing

### Test directo del servicio:

```powershell
# Generar token
$body = @{ 
    cardNumber = "4111111111111111"
    expiryMonth = 12
    expiryYear = 2026
    cvv = "123"
} | ConvertTo-Json

$tokenResp = Invoke-RestMethod -Method Post `
    -Uri "http://localhost:3005/payment/token" `
    -Body $body `
    -ContentType "application/json"

Write-Host "Token: $($tokenResp.token)"

# Procesar cargo
$chargeBody = @{
    userId = "user_123"
    amount = 50
    token = $tokenResp.token
} | ConvertTo-Json

$chargeResp = Invoke-RestMethod -Method Post `
    -Uri "http://localhost:3005/payment/charge" `
    -Body $chargeBody `
    -ContentType "application/json"

Write-Host "Transaction: $($chargeResp.transactionId)"
```

### Test a través de Web API:

```powershell
# Endpoint de desarrollo que usa Payment Service internamente
$body = @{
    cardNumber = "4111111111111111"
    expiryMonth = 12
    expiryYear = 2026
    cvv = "123"
} | ConvertTo-Json

$response = Invoke-RestMethod -Method Post `
    -Uri "http://localhost:3000/dev/payment/mock-token" `
    -Body $body `
    -ContentType "application/json"

Write-Host "Token desde Web API: $($response.token)"
```

## 🔧 Configuración

Variables de entorno:

```env
PORT=3005
NODE_ENV=production
REDIS_HOST=redis
REDIS_PORT=6379
```

## 📦 Dependencias

- **express**: Web framework
- **ioredis**: Cliente Redis para almacenamiento de tokens
- **dotenv**: Gestión de variables de entorno
- **typescript**: Tipado estático

## 🚀 Deployment

### Docker:

```bash
# Build
docker build -t payment-service .

# Run standalone
docker run -d \
  -p 3005:3005 \
  -e REDIS_HOST=redis \
  -e REDIS_PORT=6379 \
  --name payment-service \
  payment-service

# Con docker-compose
docker-compose up -d payment-service
```

## 📊 Logs

El servicio genera logs estructurados en JSON:

```json
{
  "type": "payment",
  "action": "tokenGenerated",
  "token": "tok_mock_1763040846...",
  "brand": "Visa",
  "last4": "1111",
  "timestamp": "2025-11-13T13:40:46.582Z"
}
```

## 🔄 Migración

### Antes (código en Web API y Core):
- `wlsb-web-api/src/services/payment.adapter.mock.ts` → Token generation
- `wlsb-core/src/infrastructure/adapters/MockPaymentAdapter.ts` → Charge processing

### Después (Payment Service):
- `payment-service/src/services/mock-payment.service.ts` → Ambas funciones
- `wlsb-web-api/src/clients/payment.client.ts` → HTTP client
- `wlsb-core/src/clients/payment.client.ts` → HTTP client

## ✅ Verificación

Todos los servicios funcionando:

```powershell
# Payment Service health
curl http://localhost:3005/payment/health

# Web API usando Payment Service
curl -X POST http://localhost:3000/dev/payment/mock-token \
  -H "Content-Type: application/json" \
  -d '{"cardNumber":"4111111111111111","expiryMonth":12,"expiryYear":2026,"cvv":"123"}'
```

## 🎯 Próximos pasos

1. ✅ Payment Service creado y funcionando
2. ✅ Web API integrado con Payment Service
3. ✅ Core integrado con Payment Service
4. ✅ Tests end-to-end de carga de wallet
5. ✅ Documentación de API completa
6. ✅ Eliminación de código legacy (payment.adapter.mock.ts, MockPaymentAdapter.ts, dependencies.ts)
