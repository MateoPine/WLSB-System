# ADR-006: JWS con RS256 para Firma de Mensajes LSO

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema LSO (Live Sports Odds) genera eventos deportivos con el LSO Generator (Gemini AI) que deben ser consumidos por el Core de WLSB. El flujo es:

```
LSO Generator → RabbitMQ → LSO Adapter → RabbitMQ → LSO Worker (Core)
```

### Requisitos de Seguridad

1. **Autenticidad**: Core debe verificar que el mensaje proviene realmente del LSO Adapter
2. **Integridad**: Detectar cualquier modificación del mensaje en tránsito
3. **No-repudio**: LSO Adapter no puede negar haber enviado un mensaje
4. **Anti-replay**: Prevenir que atacantes reenvíen mensajes válidos

### Problema

Sin firma criptográfica, un atacante podría:

```typescript
// Atacante intercepta mensaje en RabbitMQ
const fakeEvent = {
  events: [{
    id: "fake-event-123",
    league: "Premier League",
    homeTeam: "Arsenal",
    awayTeam: "Chelsea",
    startTime: "2025-11-10T20:00:00Z"
  }],
  odds: [{
    eventId: "fake-event-123",
    home: 1.01,  // ¡Cuotas trucadas!
    draw: 99.0,
    away: 99.0
  }]
};

// Publicar a lso.incoming.queue
rabbitmq.publish('lso.incoming', fakeEvent);
```

**Consecuencias**:
- Eventos deportivos falsos en la plataforma
- Odds manipuladas para fraude
- Pérdida de confianza del usuario
- Pérdidas financieras

### Amenazas Específicas

1. **Man-in-the-middle**: Modificar eventos en RabbitMQ
2. **Replay attacks**: Reenviar eventos antiguos
3. **Spoofing**: Inyectar eventos falsos
4. **Data tampering**: Alterar odds para beneficio del atacante

## Decisión

**Implementar JWS (JSON Web Signature) con RS256 (RSA + SHA-256)**

### Arquitectura de Firma

```
┌────────────────────────────────────────┐
│      LSO Adapter (Signer)              │
├────────────────────────────────────────┤
│  1. Generate payload:                  │
│     {                                  │
│       events: [...],                   │
│       odds: [...],                     │
│       jti: uuid(),  ← Unique ID        │
│       iat: timestamp ← Issued at       │
│     }                                  │
│                                        │
│  2. Sign with RS256:                   │
│     privateKey = RSA 2048-bit          │
│     jws = sign(payload, privateKey)    │
│                                        │
│  3. Publish:                           │
│     { jws: "eyJhbGc..." }              │
└────────────────────────────────────────┘
              ↓ RabbitMQ
┌────────────────────────────────────────┐
│    LSO Worker (Verifier - Core)        │
├────────────────────────────────────────┤
│  1. Fetch public key:                  │
│     GET http://lso-adapter/.well-known │
│          /jwks.json                    │
│                                        │
│  2. Verify signature:                  │
│     verify(jws, publicKey)             │
│     → Throws if invalid                │
│                                        │
│  3. Anti-replay check:                 │
│     if (redis.exists(jti)) {           │
│       reject("Replay attack")          │
│     }                                  │
│     redis.set(jti, 1, TTL=3600)        │
│                                        │
│  4. Process event:                     │
│     mysql.insert(events, odds)         │
└────────────────────────────────────────┘
```

### Implementación

#### 1. Generación de Claves RSA (LSO Adapter)

```bash
# lso-adapter/scripts/generateKeys.ts
openssl genrsa -out keys/private.key 2048
openssl rsa -in keys/private.key -pubout -out keys/public.key

# Exportar a JWK (JSON Web Key)
{
  "keys": [{
    "kty": "RSA",
    "kid": "lso-adapter-2025-001",
    "use": "sig",
    "alg": "RS256",
    "n": "...",  # Public modulus
    "e": "AQAB"  # Public exponent
  }]
}
```

**Archivo**: `lso-adapter/src/scripts/generateKeys.ts`

#### 2. Firma JWS (LSO Adapter)

```typescript
import { SignJWT } from 'jose';
import { v4 as uuidv4 } from 'uuid';

async function signPayload(events: Event[], odds: Odds[]) {
  const payload = {
    events,
    odds,
    jti: uuidv4(),        // JWT ID para anti-replay
    iat: Math.floor(Date.now() / 1000),  // Issued at
    source: 'lso-adapter'
  };

  const jws = await new SignJWT(payload)
    .setProtectedHeader({
      alg: 'RS256',
      typ: 'JWT',
      kid: 'lso-adapter-2025-001'
    })
    .sign(privateKey);

  return { jws };
}
```

**Archivo**: `lso-adapter/src/services/jwsService.ts`

#### 3. Exposición de JWKS Público

```typescript
// lso-adapter/src/routes/index.ts
app.get('/.well-known/jwks.json', (req, res) => {
  res.json({
    keys: [{
      kty: "RSA",
      kid: "lso-adapter-2025-001",
      use: "sig",
      alg: "RS256",
      n: publicKeyModulus,
      e: "AQAB"
    }]
  });
});
```

**Accesible en**: `http://lso-adapter:3003/.well-known/jwks.json`

#### 4. Verificación JWS (Core)

```typescript
import { jwtVerify, createRemoteJWKSet } from 'jose';

async function verifyJWS(jws: string) {
  // Fetch public key desde LSO Adapter
  const JWKS = createRemoteJWKSet(
    new URL('http://lso-adapter:3003/.well-known/jwks.json')
  );

  // Verificar firma
  const { payload } = await jwtVerify(jws, JWKS, {
    algorithms: ['RS256']
  });

  // Extraer datos
  return {
    valid: true,
    jti: payload.jti,
    events: payload.events,
    odds: payload.odds
  };
}
```

**Archivo**: `wlsb-core/src/services/jwsVerificationService.ts`

#### 5. Anti-Replay con JTI

```typescript
// wlsb-core/src/workers/lsoWorker.ts
const jti = verificationResult.jti;

// Check si ya procesamos este JTI
const exists = await redis.exists(`jti:${jti}`);
if (exists) {
  console.warn('⚠️ Replay attack detected');
  channel.ack(msg);  // ACK para no reprocesar
  return;
}

// Marcar JTI como procesado (TTL 1 hora)
await redis.set(`jti:${jti}`, '1', 'EX', 3600);

// Procesar evento...
```

**Archivo**: `wlsb-core/src/workers/lsoWorker.ts` (líneas 54-71)

## Alternativas Consideradas

### Alternativa 1: HMAC (HS256) - Shared Secret

```typescript
const signature = HMAC_SHA256(payload, sharedSecret);
```

**Rechazada por**:
- ❌ **Shared secret**: LSO Adapter y Core deben compartir la misma clave
- ❌ **No-repudio débil**: Ambos pueden generar firmas válidas
- ❌ **Rotación de claves compleja**: Cambiar secret requiere coordinar ambos servicios
- ❌ **Menos estándar**: RS256 es recomendación de IETF RFC 7518

### Alternativa 2: API Keys sin Firma

```typescript
headers: {
  'X-LSO-API-Key': 'secret-key-12345'
}
```

**Rechazada por**:
- ❌ **No garantiza integridad**: Atacante puede modificar payload
- ❌ **Replay attacks**: Misma API key para todos los mensajes
- ❌ **No estándar**: Requiere lógica custom de validación
- ❌ **Rotación manual**: Cambiar API key requiere restart de servicios

### Alternativa 3: Sin Firma (Confiar en Network Security)

```typescript
// Solo RabbitMQ con autenticación
rabbitmq.consume('lso.incoming', (msg) => {
  processEvent(msg);  // Sin validar origen
});
```

**Rechazada por**:
- ❌ **Confianza ciega**: Asume que RabbitMQ es inviolable
- ❌ **Insider threat**: Admin de RabbitMQ puede inyectar mensajes
- ❌ **Network compromise**: Si RabbitMQ se compromete, todo el sistema cae
- ❌ **No compliance**: Auditoría requiere prueba criptográfica de origen

## Consecuencias

### Positivas ✅

1. **Autenticidad criptográfica**:
   - Solo LSO Adapter puede firmar mensajes válidos (private key secreta)
   - Core verifica con public key (no necesita secret)

2. **Integridad garantizada**:
   - Cualquier modificación del payload invalida la firma
   - Detectado automáticamente en verificación

3. **No-repudio fuerte**:
   - LSO Adapter no puede negar haber enviado mensaje firmado
   - Útil para auditoría y compliance

4. **Estándar de industria**:
   - JWS es RFC 7515 (IETF)
   - RS256 recomendado por OWASP
   - Compatible con OAuth2 / OpenID Connect

5. **Rotación de claves simplificada**:
   - Generar nuevo par RSA
   - Publicar en JWKS con nuevo `kid`
   - Core automáticamente usa nueva clave

6. **Anti-replay integrado**:
   - JTI (JWT ID) único por mensaje
   - Redis tracking previene duplicados

### Negativas ❌

1. **Performance overhead**:
   - Firma RSA: ~5-10ms por mensaje
   - Verificación: ~3-5ms
   - **Aceptable**: Procesamiento LSO no requiere <100ms

2. **Complejidad de gestión de claves**:
   - Private key debe estar segura (volumen Docker con permisos restringidos)
   - Rotación requiere proceso manual
   - **Mitigado**: Keys en `lso-adapter/keys/` con `.gitignore`

3. **Tamaño del mensaje**:
   - JWS agrega ~200-300 bytes al payload
   - **Aceptable**: Eventos LSO ya son ~1-5 KB

4. **Dependencia de LSO Adapter**:
   - Si LSO Adapter está caído, Core no puede fetch JWKS
   - **Mitigado**: `createRemoteJWKSet` cachea claves

### Mitigaciones Implementadas

```yaml
# docker-compose.yml
lso-adapter:
  volumes:
    - ./lso-adapter/keys:/app/keys:ro  # Read-only mount
  environment:
    PRIVATE_KEY_PATH: /app/keys/private.key
    PUBLIC_KEY_PATH: /app/keys/public.key
```

```typescript
// jwsVerificationService.ts
// Cachear JWKS para no hacer HTTP request por cada mensaje
const JWKS = createRemoteJWKSet(
  new URL('http://lso-adapter:3003/.well-known/jwks.json'),
  { cooldownDuration: 300000 }  // Cache por 5 minutos
);
```

## Estructura del JWS

```json
// Header
{
  "alg": "RS256",
  "typ": "JWT",
  "kid": "lso-adapter-2025-001"
}

// Payload
{
  "events": [
    {
      "id": "evt-12345",
      "league": "Premier League",
      "homeTeam": "Arsenal",
      "awayTeam": "Chelsea",
      "startTime": "2025-11-10T20:00:00Z",
      "sport": "football",
      "country": "England"
    }
  ],
  "odds": [
    {
      "eventId": "evt-12345",
      "home": 2.10,
      "draw": 3.20,
      "away": 3.50
    }
  ],
  "jti": "550e8400-e29b-41d4-a716-446655440000",
  "iat": 1699564800,
  "source": "lso-adapter"
}

// Signature
RSASSA-PKCS1-v1_5 using SHA-256
```

## Flujo de Seguridad Completo

```
1. LSO Generator → Fixtures (JSON)
2. LSO Adapter Worker:
   - Consume fixtures
   - Map to internal format
   - Generate JTI (uuid)
   - Sign with RS256
   - Publish { jws: "..." } to RabbitMQ

3. RabbitMQ → lso.incoming.queue

4. LSO Worker (Core):
   - Consume message
   - Fetch JWKS from LSO Adapter
   - Verify JWS signature
   - Extract JTI
   - Check Redis anti-replay
   - Mark JTI as processed
   - Distributed lock by eventId
   - Persist to MySQL
   - ACK message
```

## Referencias

- [RFC 7515 - JSON Web Signature (JWS)](https://www.rfc-editor.org/rfc/rfc7515)
- [RFC 7518 - JSON Web Algorithms (JWA)](https://www.rfc-editor.org/rfc/rfc7518)
- [RFC 8725 - JWS Best Practices](https://www.rfc-editor.org/rfc/rfc8725)
- [OWASP - Cryptographic Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- Código fuente:
  - `lso-adapter/src/services/jwsService.ts`
  - `wlsb-core/src/services/jwsVerificationService.ts`
  - `lso-adapter/src/scripts/generateKeys.ts`
  - `wlsb-core/src/workers/lsoWorker.ts` (líneas 40-71)

## Notas

- Private key NUNCA debe commitearse a Git (`.gitignore`)
- JWKS público está accesible sin autenticación (es público por diseño)
- Rotación de claves: Generar nuevo par, agregar a JWKS con nuevo `kid`, deprecar antiguo después de 30 días
- Anti-replay TTL de 1 hora es suficiente dado que eventos LSO se procesan en <5 minutos

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
