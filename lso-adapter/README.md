# 🔐 LSO Adapter - Live Sports Oracle Adapter

Adaptador para procesar, validar, deduplicar y firmar fixtures con JWS (JSON Web Signature).

**Sprint 2 - Día 7** ✅

---

## 📋 Características

✅ **Pipeline completo**: Validate → Deduplicate → Map  
✅ **JWS Signing**: Firma con RS256 (RSA + SHA-256)  
✅ **JWKS Endpoint**: Expone clave pública para verificación  
✅ **Deduplicación**: Redis cache con TTL configurable  
✅ **TypeScript**: Tipos estrictos con Zod schemas  
✅ **Express Server**: Endpoints HTTP  
✅ **Tests**: Suite completa con Jest  

---

## 🚀 Instalación

### Paso 1: Instalar dependencias

```bash
cd lso-adapter
npm install
```

### Paso 2: Configurar variables de entorno

```bash
cp .env.example .env
```

Edita `.env`:

```env
PORT=3001
REDIS_HOST=localhost
REDIS_PORT=6379
```

### Paso 3: Generar claves RSA

```bash
npm run generate-keys
```

Esto crea:
- `keys/private.key` - Clave privada (para firmar)
- `keys/public.key` - Clave pública (para verificar)
- `keys/public.jwk` - Clave pública en formato JWK

**⚠️ IMPORTANTE**: NUNCA commitear `keys/private.key`

---

## 🎮 Uso

### 1. Iniciar Redis

```bash
# Docker
docker run -d -p 6379:6379 redis:latest

# O con docker-compose
docker-compose up -d redis
```

### 2. Iniciar servidor

```bash
npm run dev
```

El servidor escuchará en `http://localhost:3001`

### 3. Procesar fixtures

```bash
# Procesar el archivo más reciente en ./generated/
npm run process-fixtures

# O especificar un archivo
npm run process-fixtures ./generated/fixtures-2025-11-04.json
```

---

## 📍 Endpoints

### GET /.well-known/jwks.json

Expone la clave pública en formato JWKS para que otros servicios puedan verificar las firmas.

**Respuesta:**
```json
{
  "keys": [
    {
      "kty": "RSA",
      "use": "sig",
      "kid": "lso-key-1",
      "alg": "RS256",
      "n": "...",
      "e": "AQAB"
    }
  ]
}
```

### GET /health

Health check del servicio.

**Respuesta:**
```json
{
  "status": "healthy",
  "timestamp": "2025-11-04T10:00:00.000Z",
  "services": {
    "jws": true,
    "redis": true
  }
}
```

### GET /stats

Estadísticas del adapter.

**Respuesta:**
```json
{
  "timestamp": "2025-11-04T10:00:00.000Z",
  "jws": {
    "keyId": "lso-key-1",
    "issuer": "lso-adapter",
    "algorithm": "RS256"
  },
  "deduplication": {
    "totalEvents": 150,
    "memoryUsed": "1.2M"
  }
}
```

---

## 🔄 Pipeline

El adapter procesa fixtures en 3 etapas:

### 1️⃣ Validate

- Valida estructura con Zod schemas
- Verifica que sea fútbol
- Valida UUIDs
- Verifica odds (mínimo 3 por evento)

### 2️⃣ Deduplicate

- Verifica contra Redis cache
- TTL configurable (default: 7 días)
- Filtra eventos ya procesados

### 3️⃣ Map

- Mapea al formato interno
- Renombra campos (`scheduledAt` → `startTime`)
- Genera IDs únicos para odds
- Agrega metadata

---

## 🔐 JWS (JSON Web Signature)

### Estructura del JWS

Un JWS tiene 3 partes separadas por `.`:

```
header.payload.signature
```

**Header:**
```json
{
  "alg": "RS256",
  "typ": "JWT",
  "kid": "lso-key-1"
}
```

**Payload:**
```json
{
  "events": [...],
  "odds": [...],
  "metadata": {...},
  "iss": "lso-adapter",
  "iat": 1730000000,
  "exp": 1730003600,
  "jti": "uuid-here"
}
```

**Signature:** Firma RSA del header + payload

### Verificar JWS

Otros servicios pueden verificar el JWS:

1. Fetch JWKS: `GET /.well-known/jwks.json`
2. Importar clave pública
3. Verificar firma con `jose.jwtVerify()`

---

## 📁 Estructura del Proyecto

```
lso-adapter/
├── src/
│   ├── config/
│   │   └── redis.ts              # Cliente Redis
│   ├── services/
│   │   ├── jwsService.ts         # Firma/verifica JWS
│   │   ├── validationService.ts  # Validación
│   │   ├── deduplicationService.ts  # Deduplicación
│   │   ├── mappingService.ts     # Mapeo
│   │   └── pipelineService.ts    # Pipeline completo
│   ├── routes/
│   │   └── index.ts              # Rutas Express
│   ├── scripts/
│   │   ├── generateKeys.ts       # Generar claves RSA
│   │   └── processFixtures.ts    # Procesar fixtures
│   ├── types/
│   │   └── index.ts              # Tipos y schemas
│   └── index.ts                  # Servidor Express
├── tests/
│   └── adapter.test.ts           # Tests
├── keys/                         # Claves RSA (generadas)
├── generated/                    # Input (fixtures del Generator)
├── output/                       # Output (JWS firmados)
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🧪 Tests

```bash
npm test
```

Tests incluidos:
- ✅ JWS Service (firma/verifica)
- ✅ Validation Service
- ✅ Mapping Service
- ✅ UUID validation
- ✅ Pipeline integration

---

## 📊 Flujo Completo

```
LSO Generator
    ↓ (genera fixtures.json)
    ↓
LSO Adapter
    ↓ Validate (Zod schemas)
    ↓ Deduplicate (Redis)
    ↓ Map (formato interno)
    ↓ Sign (JWS RS256)
    ↓
Output (signed-*.json)
    ↓
RabbitMQ (Día 8) →
Core Workers (Día 9)
```

---

## 🔒 Seguridad

### Claves RSA

- ✅ Privada: NUNCA commitear, en `.gitignore`
- ✅ Pública: Se puede compartir via JWKS
- ✅ Algoritmo: RS256 (2048 bits)
- ✅ Rotación: Regenerar periódicamente

### JWS Claims

- `iss`: Identificador del emisor
- `iat`: Timestamp de emisión
- `exp`: Timestamp de expiración (1 hora)
- `jti`: ID único (anti-replay)

### Redis

- TTL de 7 días para eventos procesados
- Evita re-procesamiento de duplicados
- Memory-efficient

---

## 🐛 Troubleshooting

### Error: "JWS Service not initialized"

```bash
# Genera las claves
npm run generate-keys
```

### Error: "Redis connection failed"

```bash
# Verifica que Redis esté corriendo
docker ps

# Inicia Redis
docker run -d -p 6379:6379 redis:latest
```

### Error: "No JSON found in generated/"

```bash
# Copia fixtures del Generator
cp ../lso-generator-gemini/generated/*.json ./generated/
```

---

## 📈 Próximos Pasos (Sprint 2)

- ✅ **Día 6**: LSO Generator (COMPLETADO)
- ✅ **Día 7**: LSO Adapter (COMPLETADO)
- ⏭️ **Día 8**: LSO → RabbitMQ (Publisher)
- ⏭️ **Día 9**: Core LSO Workers
- ⏭️ **Día 10**: Integration tests

---

## 💡 Comandos Útiles

```bash
# Desarrollo
npm run dev              # Servidor con hot-reload
npm run build            # Compilar TypeScript
npm start                # Servidor producción

# Scripts
npm run generate-keys    # Generar claves RSA
npm run process-fixtures # Procesar fixtures

# Testing
npm test                 # Ejecutar tests
npm test -- --coverage   # Con coverage
```

---

## 📝 Notas de Desarrollo

### ¿Por qué JWS y no JWT?

JWS (JSON Web Signature) es la parte de firma de JWT. Usamos JWS porque solo necesitamos firmar el payload, no agregar claims adicionales (aunque igual los agregamos para seguir el estándar).

### ¿Por qué RS256?

- Asimétrico: Clave privada para firmar, pública para verificar
- Seguro: 2048 bits de RSA
- Estándar: Ampliamente soportado (jose library)

### ¿Por qué Redis?

- Rápido: In-memory cache
- TTL automático: Expira eventos viejos
- Simple: Operaciones básicas (get/set)

---

## 📄 Licencia

Proyecto académico - Universidad ORT Uruguay  
Arquitectura de Software - 2025  

---

## ✨ Créditos

**Dev 1** - Sprint 2, Día 7  
LSO Adapter con JWS + JWKS + Pipeline  

---

**¿Preguntas?** Revisa los logs o los tests para más detalles.
