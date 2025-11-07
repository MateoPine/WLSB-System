# 🚀 INSTRUCCIONES PARA EJECUTAR TESTS - DÍA 6 Y 7

## ⚠️ ESTADO ACTUAL

**Docker Desktop:** ❌ NO está corriendo  
**Dependencias:** ✅ Instaladas (npm install completado)  
**Tests creados:** ✅ Día 6 (54 tests) + Día 7 (22 tests)  

---

## 📋 PASOS PARA EJECUTAR LOS TESTS

### Paso 1: Iniciar Docker Desktop

1. Abrir **Docker Desktop** desde el menú de Windows
2. Esperar a que aparezca "Docker Desktop is running"
3. Verificar en PowerShell:

```powershell
docker ps
```

**Resultado esperado:** Debe mostrar tabla de containers (puede estar vacía)

---

### Paso 2: Iniciar Servicios MySQL y Redis

```powershell
# Navegar al directorio raíz del proyecto
cd "c:\Users\User\OneDrive - Facultad de Ingenieria - Universidad ORT Uruguay\Desktop\obligatorio-315078-289379-283558"

# Iniciar MySQL y Redis
docker-compose up -d mysql redis

# Esperar 10 segundos
Start-Sleep -Seconds 10

# Verificar que estén corriendo
docker-compose ps
```

**Resultado esperado:**
```
NAME              STATUS    PORTS
wlsb-mysql        Up        3306/tcp
wlsb-redis        Up        6379/tcp
```

---

### Paso 3: Verificar Conexión a Servicios

```powershell
# Verificar MySQL
docker exec wlsb-mysql mysqladmin -uwlsb_user -pwlsb_secret ping
# Debe responder: mysqld is alive

# Verificar Redis
docker exec wlsb-redis redis-cli ping
# Debe responder: PONG
```

---

### Paso 4: Ejecutar Tests

#### Opción A: Script Interactivo (RECOMENDADO)

```powershell
cd wlsb-core
powershell -ExecutionPolicy Bypass -File .\test-all-sprint2.ps1
```

Luego seleccionar:
- **Opción 1:** Todos los tests (Día 6 + Día 7) - 76 tests
- **Opción 2:** Solo Día 6 - 54 tests
- **Opción 3:** Solo Día 7 - 22 tests

---

#### Opción B: NPM Directo

##### Solo Día 6 (LoadWallet - 54 tests):
```powershell
cd wlsb-core
npm test -- tests/services/loadWallet.test.ts tests/services/paymentAdapter.mock.test.ts
```

##### Solo Día 7 (LSO Flow - 22 tests):
```powershell
cd wlsb-core
npm test -- tests/integration/lsoFlow.test.ts
```

##### Ambos días (76 tests):
```powershell
cd wlsb-core
npm test
```

---

#### Opción C: Test Específico

```powershell
cd wlsb-core

# Ejemplo: Test de evento LSO
npm test -- lsoFlow.test.ts -t "should store valid event in MySQL"

# Ejemplo: Test de LoadWallet
npm test -- loadWallet.test.ts -t "should successfully load wallet"
```

---

## 🐛 SOLUCIÓN DE PROBLEMAS

### ❌ Error: "Docker daemon is not running"

**Solución:** Iniciar Docker Desktop y esperar a que esté completamente levantado

---

### ❌ Error: "MySQL connection refused"

```powershell
# Verificar que MySQL esté corriendo
docker ps | Select-String mysql

# Si no está, iniciar:
docker-compose up -d mysql
Start-Sleep -Seconds 10

# Ver logs si hay problemas:
docker-compose logs mysql
```

---

### ❌ Error: "Redis connection refused"

```powershell
# Verificar que Redis esté corriendo
docker ps | Select-String redis

# Si no está, iniciar:
docker-compose up -d redis
Start-Sleep -Seconds 5

# Ver logs si hay problemas:
docker-compose logs redis
```

---

### ❌ Error: "Replay attack detected" en tests

**Causa:** Redis tiene nonces guardados de ejecución previa

**Solución:**
```powershell
docker exec wlsb-redis redis-cli FLUSHALL
```

Luego re-ejecutar tests.

---

### ❌ Error: "Could not acquire lock"

**Causa:** Lock quedó bloqueado de ejecución previa

**Solución:**
```powershell
# Limpiar locks
docker exec wlsb-redis redis-cli DEL "lock:odds:*"

# O limpiar todo
docker exec wlsb-redis redis-cli FLUSHALL
```

---

### ❌ Tests fallan aleatoriamente

**Causa:** Race conditions

**Solución:** Ejecutar en modo secuencial:
```powershell
cd wlsb-core
npm test -- --runInBand
```

---

## 📊 RESULTADOS ESPERADOS

### Día 6: LoadWallet Tests (54 tests)

```
PASS  tests/services/loadWallet.test.ts
  ✓ LoadWallet Service (27 tests)
    ✓ E2E Flow (8 tests)
    ✓ Payment Declined (7 tests)
    ✓ Idempotency (5 tests)
    ✓ Edge Cases (4 tests)
    ✓ Repository Integration (3 tests)

PASS  tests/services/paymentAdapter.mock.test.ts
  ✓ Payment Adapter Mock (27 tests)
    ✓ Token Generation (5 tests)
    ✓ Payment Processing (8 tests)
    ✓ Idempotency Support (6 tests)
    ✓ Error Scenarios (5 tests)
    ✓ Transaction Management (3 tests)

Tests: 54 passed, 54 total
```

---

### Día 7: LSO Flow Tests (22 tests)

```
PASS  tests/integration/lsoFlow.test.ts
  ✓ LSO Flow Integration Tests (22 tests)
    ✓ LSO publica evento → MySQL (4 tests)
    ✓ LSO publica odds → Redis (5 tests)
    ✓ JWS inválido → rechazado (6 tests)
    ✓ Replay attack → detectado (6 tests)
    ✓ Complete Integration (1 test)

Tests: 22 passed, 22 total
```

---

### Ambos días (76 tests)

```
Test Suites: 3 passed, 3 total
Tests:       76 passed, 76 total
Snapshots:   0 total
Time:        XX.XXXs
```

---

## ✅ CHECKLIST PRE-EJECUCIÓN

Antes de ejecutar tests, verificar:

- [ ] Docker Desktop está corriendo
- [ ] `docker ps` funciona sin errores
- [ ] MySQL container está UP
- [ ] Redis container está UP
- [ ] `docker exec wlsb-mysql mysqladmin -uwlsb_user -pwlsb_secret ping` → "alive"
- [ ] `docker exec wlsb-redis redis-cli ping` → "PONG"
- [ ] Estás en directorio `wlsb-core`
- [ ] `node_modules` existe (npm install completado)

---

## 📁 ARCHIVOS DE TESTS

### Día 6 (LoadWallet)
```
wlsb-core/
├── tests/
│   └── services/
│       ├── loadWallet.test.ts              (27 tests)
│       ├── paymentAdapter.mock.test.ts     (27 tests)
│       └── README-LOADWALLET-TESTS.md
└── test-loadwallet.ps1
```

### Día 7 (LSO Flow)
```
wlsb-core/
├── tests/
│   └── integration/
│       ├── lsoFlow.test.ts                 (22 tests)
│       └── README-LSO-FLOW-TESTS.md
└── test-all-sprint2.ps1
```

---

## 🎯 QUICK START (RESUMEN)

Si solo quieres ejecutar los tests rápidamente:

```powershell
# 1. Iniciar Docker Desktop (GUI)

# 2. Iniciar servicios
cd "c:\Users\User\OneDrive - Facultad de Ingenieria - Universidad ORT Uruguay\Desktop\obligatorio-315078-289379-283558"
docker-compose up -d mysql redis
Start-Sleep -Seconds 10

# 3. Ejecutar todos los tests
cd wlsb-core
npm test

# 4. Ver resultados
# Si todos pasan: ✅ 76 passed
# Si fallan: Ver sección "SOLUCIÓN DE PROBLEMAS"
```

---

## 📝 COMANDOS DE LIMPIEZA

Si necesitas resetear el ambiente:

```powershell
# Limpiar Redis
docker exec wlsb-redis redis-cli FLUSHALL

# Limpiar tablas MySQL
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_db -e "
  TRUNCATE TABLE events;
  TRUNCATE TABLE odds;
  TRUNCATE TABLE outbox;
  TRUNCATE TABLE wallets;
"

# Reiniciar containers
docker-compose restart mysql redis
```

---

## 📞 DOCUMENTACIÓN ADICIONAL

- **Día 6:** `wlsb-core/tests/services/README-LOADWALLET-TESTS.md`
- **Día 7:** `wlsb-core/tests/integration/README-LSO-FLOW-TESTS.md`
- **Completitud Día 6:** `DIA6-TESTS-LOADWALLET-COMPLETADO.md`
- **Completitud Día 7:** `DIA7-TESTS-LSO-FLOW-COMPLETADO.md`

---

## 🏆 OBJETIVO FINAL

Ejecutar:
```powershell
cd wlsb-core
npm test
```

Y obtener:
```
✅ Tests: 76 passed, 76 total
   ├─ Día 6 (LoadWallet): 54 tests ✅
   └─ Día 7 (LSO Flow): 22 tests ✅
```

---

**Nota:** Una vez que Docker esté corriendo, el proceso completo toma ~2 minutos:
- 10s: Iniciar MySQL/Redis
- ~60s: Ejecutar 76 tests
- ~10s: Generar reporte

**¡Éxito!** 🎉
