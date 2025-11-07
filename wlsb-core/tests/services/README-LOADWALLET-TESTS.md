# Tests LoadWallet - Día 6 (8h)

## 📋 Descripción

Suite completa de tests para el servicio de carga de wallet (LoadWallet), incluyendo:
- Tests E2E del flujo completo
- Manejo de errores de pago
- Soporte de idempotencia
- Mock Payment Adapter

## 🗂️ Archivos Creados

### 1. `tests/services/loadWallet.test.ts`
**Propósito**: Tests end-to-end del servicio LoadWalletService

**Cobertura**:
- ✅ Flujo E2E: Generate token → Load wallet → Verify balance
- ✅ Creación de entradas en Outbox (audit + notification)
- ✅ Múltiples cargas secuenciales
- ✅ Manejo de montos grandes y decimales
- ✅ Validación de errores (payment declined)
- ✅ Transacciones rollback en caso de fallo
- ✅ Idempotencia de transacciones
- ✅ Cargas concurrentes
- ✅ Edge cases (null, NaN, Infinity, etc.)

**Test Suites**:
1. **E2E Flow** (5 tests)
2. **Payment Declined - Error Handling** (7 tests)
3. **Transaction Idempotency** (3 tests)
4. **Mock Payment Adapter Behavior** (4 tests)
5. **Edge Cases** (6 tests)
6. **Integration with Repositories** (2 tests)

**Total**: 27 tests

### 2. `tests/services/paymentAdapter.mock.test.ts`
**Propósito**: Tests del Payment Adapter Mock (simulador de Stripe/PayPal)

**Cobertura**:
- ✅ Generación de tokens de pago
- ✅ Procesamiento de pagos
- ✅ Soporte de idempotency keys
- ✅ Simulación de fallos (card declined, insufficient funds)
- ✅ Manejo de latencia de red
- ✅ Edge cases y errores

**Test Suites**:
1. **Token Generation** (5 tests)
2. **Payment Processing** (7 tests)
3. **Idempotency Key Support** (5 tests)
4. **Edge Cases** (4 tests)
5. **Transaction Management** (2 tests)
6. **Error Scenarios** (4 tests)

**Total**: 27 tests

### 3. `src/repositories/OutboxRepository.ts` (actualizado)
**Cambios**:
- ✅ Agregado método `findPendingByAggregateId()` para tests

## 🚀 Ejecutar Tests

### Pre-requisitos

Asegurarse de que MySQL esté corriendo:

```bash
docker-compose up -d mysql
```

### Ejecutar todos los tests

```bash
cd wlsb-core
npm test
```

### Ejecutar solo tests de LoadWallet

```bash
npm test -- loadWallet.test.ts
```

### Ejecutar solo tests de Payment Adapter

```bash
npm test -- paymentAdapter.mock.test.ts
```

### Ejecutar con cobertura

```bash
npm test -- --coverage
```

### Modo watch (desarrollo)

```bash
npm run test:watch
```

## 📊 Escenarios de Test

### Test 1: E2E - Generate token → Load wallet → Verify balance

```typescript
// Flujo completo exitoso
const token = 'tok_mock_valid_123';
const amount = 100.50;

const result = await loadWalletService.execute(testUserId, amount, token);

expect(result.success).toBe(true);
expect(result.transactionId).toBeDefined();
expect(result.newBalance).toBe(initialBalance + amount);
```

**Verifica**:
- ✅ Token válido es aceptado
- ✅ Monto se suma al balance existente
- ✅ Transaction ID es generado
- ✅ Balance en DB es actualizado correctamente

### Test 2: Payment Declined → Error Handling

```typescript
// Payment adapter rechaza el pago
const invalidToken = 'tok_mock_decline_test';
const amount = 100;

await expect(
  loadWalletService.execute(testUserId, amount, invalidToken)
).rejects.toThrow('Card declined by issuer');

// Verificar que balance NO cambió
const wallet = await WalletRepository.findByUserId(testUserId);
expect(wallet.balance).toBe(initialBalance);
```

**Verifica**:
- ✅ Error es propagado correctamente
- ✅ Balance NO es modificado
- ✅ Outbox NO tiene nuevas entradas
- ✅ Transacción es revertida (rollback)

### Test 3: Idempotency Key → Mismo Resultado

```typescript
// Mismo idempotency key = mismo transaction ID
const token = 'tok_mock_test';
const amount = 100;
const idempotencyKey = 'idem_key_123';

const result1 = await paymentAdapter.processPayment(token, amount, idempotencyKey);
const result2 = await paymentAdapter.processPayment(token, amount, idempotencyKey);

expect(result1.transactionId).toBe(result2.transactionId);
```

**Verifica**:
- ✅ Mismo idempotency key retorna mismo transaction ID
- ✅ No hay duplicación de transacciones
- ✅ Funciona con peticiones concurrentes
- ✅ Diferentes keys generan diferentes transacciones

### Test 4: Mock Payment Adapter

```typescript
// Simula payment provider externo
class PaymentAdapterMock {
  async processPayment(token, amount, idempotencyKey?) {
    // Simular latencia de red
    await sleep(50);
    
    // Check idempotency
    if (idempotencyKey && alreadyProcessed(idempotencyKey)) {
      return previousResult;
    }
    
    // Validar token
    if (!token.startsWith('tok_mock_')) {
      return { success: false, error: 'Invalid token' };
    }
    
    // Simular fallo aleatorio (2%)
    if (Math.random() < 0.02) {
      return { success: false, error: 'Payment error' };
    }
    
    // Éxito
    return { 
      success: true, 
      transactionId: generateTxnId() 
    };
  }
}
```

**Características**:
- ✅ Genera tokens realistas (`tok_mock_...`)
- ✅ Simula latencia de red (50-250ms)
- ✅ Soporta idempotency keys
- ✅ Simula fallos aleatorios (2% rate)
- ✅ Tokens específicos para testing (`tok_mock_decline`, `tok_mock_insufficient`)

## 🧪 Estructura de Tests

### LoadWallet Tests

```
LoadWalletService
├── E2E Flow
│   ├── should successfully load wallet with valid token
│   ├── should create outbox entries for audit and notification
│   ├── should handle multiple sequential loads
│   ├── should handle large amounts correctly
│   └── should handle decimal precision correctly
├── Payment Declined - Error Handling
│   ├── should throw error with invalid payment token
│   ├── should not modify wallet balance when payment fails
│   ├── should validate amount is greater than zero
│   ├── should not create outbox entries when payment fails
│   └── should rollback transaction when payment fails
├── Transaction Idempotency
│   ├── should generate unique transaction IDs
│   ├── should maintain consistency across concurrent loads
│   └── should have consistent timestamps
├── Mock Payment Adapter Behavior
│   ├── should accept tokens with tok_ prefix
│   ├── should reject tokens without tok_ prefix
│   ├── should simulate network latency
│   └── should generate transaction IDs with timestamp
├── Edge Cases
│   ├── should handle minimum valid amount (0.01)
│   ├── should handle very small decimal amounts
│   ├── should reject null/undefined amount
│   ├── should reject null/undefined token
│   ├── should reject NaN amount
│   └── should reject Infinity amount
└── Integration with Repositories
    ├── should correctly interact with WalletRepository
    └── should correctly interact with OutboxRepository
```

### Payment Adapter Tests

```
Payment Adapter Mock
├── Token Generation
│   ├── should generate valid token
│   ├── should generate unique tokens
│   ├── should reject invalid card number
│   ├── should reject invalid expiry month
│   └── should reject expired card
├── Payment Processing
│   ├── should successfully process valid payment
│   ├── should reject invalid token format
│   ├── should reject zero/negative amount
│   ├── should simulate card decline
│   ├── should simulate insufficient funds
│   └── should have network latency
├── Idempotency Key Support
│   ├── should return same transaction ID for same key
│   ├── should return different IDs for different keys
│   ├── should support multiple concurrent requests
│   ├── should work without idempotency key
│   └── should preserve idempotency
├── Edge Cases
│   ├── should handle very small amounts (0.01)
│   ├── should handle very large amounts
│   ├── should handle decimal amounts
│   └── should handle concurrent payment requests
├── Transaction Management
│   ├── should clear processed transactions
│   └── should generate transaction IDs with timestamp
└── Error Scenarios
    ├── should handle undefined token gracefully
    ├── should handle null amount gracefully
    ├── should handle NaN amount gracefully
    └── should handle empty string token
```

## 📈 Cobertura de Código

### Esperado

- **LoadWalletService**: 100%
- **WalletRepository**: 80%+
- **OutboxRepository**: 70%+
- **Payment Adapter Mock**: 100%

### Métricas

```bash
# Ejecutar con reporte de cobertura
npm test -- --coverage

# Ver reporte HTML
open coverage/index.html
```

## 🔍 Verificar Tests

### 1. Verificar que todos los tests pasen

```bash
npm test

# Output esperado:
# PASS  tests/services/loadWallet.test.ts (15.234s)
#   LoadWalletService
#     ✓ should successfully load wallet (245ms)
#     ✓ should create outbox entries (198ms)
#     ... (25 more)
# 
# Test Suites: 2 passed, 2 total
# Tests:       54 passed, 54 total
# Snapshots:   0 total
# Time:        20.456s
```

### 2. Verificar cobertura

```bash
npm test -- --coverage

# Output esperado:
# ----------------------|---------|----------|---------|---------|
# File                  | % Stmts | % Branch | % Funcs | % Lines |
# ----------------------|---------|----------|---------|---------|
# LoadWalletService.ts  |   100   |   100    |   100   |   100   |
# WalletRepository.ts   |   85.7  |   80.0   |   100   |   85.7  |
# OutboxRepository.ts   |   77.8  |   66.7   |   100   |   77.8  |
# ----------------------|---------|----------|---------|---------|
```

### 3. Verificar en base de datos

```bash
# Después de ejecutar tests, verificar que DB esté limpia
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core_test \
  -e "SELECT COUNT(*) FROM wallets;"

# Output: Debería tener solo los usuarios de test creados
```

## 🐛 Troubleshooting

### Tests fallan por timeout

```bash
# Aumentar timeout en jest.config.js
{
  "testTimeout": 20000  // 20 segundos
}
```

### MySQL no conecta

```bash
# Verificar que MySQL esté corriendo
docker-compose ps mysql

# Verificar variables de entorno
cat .env | grep MYSQL

# Reiniciar MySQL
docker-compose restart mysql
```

### Tests pasan localmente pero fallan en CI

```bash
# Asegurarse de que jest.setup.ts use variables correctas
process.env.MYSQL_DATABASE = 'wlsb_core_test';
process.env.NODE_ENV = 'test';
```

## 📝 Notas Importantes

1. **Tests usan base de datos real**: Los tests se ejecutan contra MySQL. Se recomienda usar una base de datos de test separada.

2. **Mock Payment Adapter**: El payment adapter mock simula comportamiento de Stripe/PayPal pero NO hace llamadas reales.

3. **Idempotency Keys**: El mock soporta idempotency keys en memoria. En producción, esto debería estar en Redis.

4. **Transacciones**: Todos los tests usan transacciones SQL para garantizar aislamiento.

5. **Limpieza**: Los tests usan `beforeAll`/`afterAll` para setup/cleanup. La DB se sincroniza con `force: true` en modo test.

## 🎯 Próximos Pasos

Para Sprint 2 - Día 8:

- [ ] Implementar Stripe adapter real
- [ ] Agregar configuración `PAYMENT_PROVIDER=stripe|mock`
- [ ] Implementar idempotency keys en Redis (no solo en memoria)
- [ ] Agregar webhooks de Stripe para confirmación de pagos
- [ ] Agregar tests de integración con Stripe Testmode

## 📚 Referencias

- [Jest Documentation](https://jestjs.io/docs/getting-started)
- [Stripe API Testing](https://stripe.com/docs/testing)
- [Idempotent Requests](https://stripe.com/docs/api/idempotent_requests)
- [LoadWalletService Source](../../src/services/LoadWalletService.ts)

---

**Desarrollado**: Sprint 2 - Día 6  
**Estado**: ✅ Completado  
**Tests Totales**: 54  
**Cobertura Esperada**: 90%+
