# 🏆 Sistema LSO Integrado - Live Sports Odds

Sistema completo de generación, distribución y procesamiento de eventos deportivos y odds en tiempo real, integrado con la plataforma WLSB.

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────────────────────────┐
│                     🎯 LSO System Architecture                  │
└─────────────────────────────────────────────────────────────────┘

1️⃣  LSO Generator (Puerto 3004)
    └─ Google Gemini AI
    └─ Genera fixtures realistas de fútbol
    └─ Actualiza odds periódicamente
    └─ Output: JSON files en /generated

                    ⬇️  Archivos JSON

2️⃣  LSO Adapter (Puerto 3003)
    ├─ Lee fixtures generados
    ├─ Valida con Zod schemas
    ├─ Firma con JWS (RS256)
    ├─ Deduplicación con Redis
    └─ Publica a RabbitMQ queue: lso.incoming.queue
    └─ Expone JWKS en /.well-known/jwks.json

                    ⬇️  RabbitMQ Queue

3️⃣  LSO Worker (dentro de wlsb-core)
    ├─ Consume de lso.incoming.queue
    ├─ Verifica firma JWS (fetch JWKS del adapter)
    ├─ Anti-replay check (Redis JTI tracking)
    ├─ Distributed locks (Redis) para odds updates
    ├─ Persiste en MySQL (events + odds tables)
    └─ Publica a Outbox (audit trail)

                    ⬇️  MySQL Database

4️⃣  WLSB Core (Puerto 3001)
    └─ API REST para apuestas
    └─ Consume eventos y odds del worker
    └─ Lógica de negocio de apuestas
```

## 🐳 Servicios Docker

| Servicio | Puerto | Descripción |
|----------|--------|-------------|
| **lso-generator** | 3004 | Generador de fixtures con Gemini AI |
| **lso-adapter** | 3003 | Firmador JWS y publicador RabbitMQ |
| **lso-worker** | - | Consumer (dentro de wlsb-core) |
| **wlsb-core** | 3001 | API de apuestas |
| **web-api** | 3000 | Gateway público |
| **nginx** | 80 | Reverse proxy |
| **mysql** | 3306 | Base de datos transaccional |
| **mongodb** | 27017 | Audit logs |
| **redis** | 6379 | Cache, anti-replay, locks |
| **rabbitmq** | 5672, 15672 | Message broker |

## 🚀 Quick Start

### 1. Configurar variables de entorno

```bash
# Copiar template
cp .env.example .env

# Editar .env y configurar:
# - GEMINI_API_KEY (para lso-generator)
# - Passwords de MySQL, RabbitMQ
# - JWT_SECRET
```

### 2. Levantar stack completo

```bash
# Levantar todos los servicios
docker-compose up -d

# Ver logs
docker-compose logs -f lso-generator lso-adapter lso-worker

# Verificar salud
docker-compose ps
```

### 3. Generar fixtures (LSO Generator)

```bash
# Entrar al contenedor del generator
docker exec -it lso-generator sh

# Generar fixtures iniciales
npm run generate

# Salir
exit
```

### 4. Procesar y publicar (LSO Adapter)

```bash
# Entrar al contenedor del adapter
docker exec -it lso-adapter sh

# Procesar fixtures y publicar a RabbitMQ
npm run process-fixtures

# O publicar archivo específico
npm run publish-to-queue

# Salir
exit
```

### 5. Verificar procesamiento (LSO Worker)

```bash
# Ver logs del worker
docker logs -f lso-worker

# Verificar eventos en MySQL
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core \
  -e "SELECT id, external_id, home_team, away_team, status FROM events LIMIT 5;"

# Verificar odds
docker exec -it wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core \
  -e "SELECT e.home_team, e.away_team, o.home, o.draw, o.away FROM odds o JOIN events e ON o.event_id = e.id LIMIT 5;"

# Verificar JTIs en Redis (anti-replay)
docker exec -it wlsb-redis redis-cli KEYS "jti:lso-adapter:*"
```

## 📊 Endpoints

### LSO Generator (3004)
```bash
# Sin endpoints HTTP (genera archivos)
```

### LSO Adapter (3003)
```bash
# Health check
curl http://localhost:3003/health

# JWKS (clave pública)
curl http://localhost:3003/.well-known/jwks.json

# Estadísticas
curl http://localhost:3003/stats
```

### WLSB Core (3001)
```bash
# Health check
curl http://localhost:3001/health

# Listar eventos (vía Web API puerto 80)
curl http://localhost/api/v1/events
```

## 🔐 Seguridad

### Firma JWS (JSON Web Signature)
- **Algoritmo**: RS256 (RSA con SHA-256)
- **Keys**: Generadas automáticamente en `lso-adapter/keys/`
- **JWKS**: Expuesto públicamente en `/.well-known/jwks.json`
- **Verificación**: Worker verifica cada mensaje antes de procesar

### Anti-Replay Protection
- **JTI (JWT ID)**: Identificador único por mensaje
- **Storage**: Redis con TTL de 3600s (1 hora)
- **Comportamiento**: Mensajes duplicados se rechazan automáticamente

### Distributed Locks
- **Propósito**: Prevenir race conditions en actualizaciones de odds
- **Storage**: Redis con TTL de 10s
- **Patrón**: Lock por evento con reintentos automáticos

## 🧪 Testing End-to-End

### Flujo completo

```bash
# 1. Generar fixture nuevo
docker exec lso-generator npm run generate

# 2. Copiar fixture a adapter
FIXTURE_FILE=$(docker exec lso-generator ls -t /app/generated | head -1)
docker cp lso-generator:/app/generated/$FIXTURE_FILE lso-adapter/generated/

# 3. Procesar y publicar
docker exec lso-adapter npm run publish-to-queue

# 4. Verificar logs del worker
docker logs --tail=50 lso-worker

# 5. Query en MySQL
docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core \
  -e "SELECT COUNT(*) as total_events FROM events;"
```

### Verificar pipeline completo

```bash
# Ver mensajes en cola RabbitMQ
docker exec wlsb-rabbitmq rabbitmqctl list_queues name messages

# Ver JTIs procesados (anti-replay)
docker exec wlsb-redis redis-cli --scan --pattern "jti:lso-adapter:*" | wc -l

# Ver locks activos
docker exec wlsb-redis redis-cli --scan --pattern "lock:odds:*"

# Ver outbox pendiente
docker exec wlsb-mysql mysql -uwlsb_user -pwlsb_secret wlsb_core \
  -e "SELECT COUNT(*) FROM outbox WHERE published_at IS NULL;"
```

## 📈 Monitoreo

### RabbitMQ Management UI
```
http://localhost:15672
User: wlsb
Password: wlsb_rabbitmq_password
```

### Métricas del Adapter
```bash
curl http://localhost:3003/stats | jq
```

### Health Checks
```bash
# Todos los servicios
for service in core web-api lso-adapter; do
  echo "$service: $(curl -s http://localhost:3001/health | jq -r .status)"
done
```

## 🛑 Troubleshooting

### Worker no consume mensajes

```bash
# Verificar que la cola existe
docker exec wlsb-rabbitmq rabbitmqctl list_queues

# Verificar conexión del worker
docker logs lso-worker | grep "Worker iniciado"

# Verificar mensajes en cola
docker exec wlsb-rabbitmq rabbitmqctl list_queues name messages consumers
```

### Error de firma JWS

```bash
# Verificar JWKS del adapter
curl http://localhost:3003/.well-known/jwks.json | jq

# Regenerar keys (SOLO DESARROLLO)
docker exec lso-adapter npm run generate-keys
docker-compose restart lso-adapter lso-worker
```

### Replay attack detectado

```bash
# Ver JTI en Redis
docker exec wlsb-redis redis-cli KEYS "jti:*"

# Limpiar JTI específico (solo testing)
docker exec wlsb-redis redis-cli DEL "jti:lso-adapter:<JTI>"

# Limpiar todos los JTIs (CUIDADO)
docker exec wlsb-redis redis-cli --scan --pattern "jti:*" | xargs docker exec -i wlsb-redis redis-cli DEL
```

### Adapter no conecta a Redis

```bash
# Verificar Redis
docker exec wlsb-redis redis-cli ping

# Ver logs del adapter
docker logs lso-adapter | grep Redis

# Reiniciar adapter
docker-compose restart lso-adapter
```

## 🔄 Actualización de Odds en Tiempo Real

El LSO Generator puede actualizar odds periódicamente:

```bash
# Iniciar updater de odds (actualiza cada minuto)
docker exec lso-generator npm run start-odds-updater
```

Luego el adapter debe procesar estos updates:

```bash
# Procesar update de odds
docker exec lso-adapter npm run process-odds-update
```

## 📁 Estructura de Archivos

```
obligatorio-315078-289379-283558/
├── docker-compose.yml           # Stack completo
├── .env.example                 # Template de configuración
│
├── lso-generator/               # 1️⃣ Generador con Gemini
│   ├── Dockerfile
│   ├── src/
│   │   ├── scripts/
│   │   │   ├── generateFixtures.ts
│   │   │   └── oddsUpdater.ts
│   │   └── services/
│   └── generated/               # Fixtures JSON generados
│
├── lso-adapter/                 # 2️⃣ Firmador JWS + RabbitMQ
│   ├── Dockerfile
│   ├── keys/                    # Claves RSA
│   │   ├── private.key
│   │   ├── public.key
│   │   └── public.jwk
│   ├── src/
│   │   ├── scripts/
│   │   │   ├── processFixtures.ts
│   │   │   └── publishToQueue.ts
│   │   └── services/
│   │       ├── jwsService.ts
│   │       ├── validationService.ts
│   │       └── publisherService.ts
│   └── output/                  # Mensajes firmados
│
└── wlsb-core/                   # 3️⃣ Worker + Core API
    ├── src/
    │   ├── workers/
    │   │   └── lsoWorker.ts     # Consumer RabbitMQ
    │   └── services/
    │       ├── jwsVerificationService.ts
    │       ├── antiReplayService.ts
    │       ├── distributedLockService.ts
    │       └── processingService.ts
    └── LSO-WORKER.md            # Documentación del worker
```

## 🎓 Referencias

- [LSO Worker Documentation](./wlsb-core/LSO-WORKER.md) - Detalles del worker
- [Docker Compose Reference](https://docs.docker.com/compose/)
- [RabbitMQ Tutorial](https://www.rabbitmq.com/tutorials/tutorial-one-javascript.html)
- [JWS Specification (RFC 7515)](https://datatracker.ietf.org/doc/html/rfc7515)
- [Redis Distributed Locks](https://redis.io/docs/manual/patterns/distributed-locks/)

## 📝 Notas Importantes

1. **GEMINI_API_KEY** es obligatoria para lso-generator
2. Las **claves RSA** del adapter se generan automáticamente al iniciar
3. El **worker** debe iniciar DESPUÉS del adapter (dependency en docker-compose)
4. Los **JTIs** se almacenan 1 hora en Redis (configurable con `ANTI_REPLAY_TTL_SECONDS`)
5. Los **locks** expiran en 10 segundos (configurable con `LOCK_TTL_SECONDS`)

## 🤝 Contribuir

Para agregar nuevos tipos de eventos o mercados:

1. Actualizar schemas en `lso-generator` y `lso-adapter`
2. Adaptar `processingService.ts` en `wlsb-core`
3. Actualizar modelos MySQL si necesario
4. Agregar tests

---

**🚀 ¡Sistema LSO listo para producción!**
