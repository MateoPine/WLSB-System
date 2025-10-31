# Notification Service - Standalone Testing Guide 🧪

Guía completa para probar el Notification Service de forma **independiente**, sin necesidad de Core o Web API.

## 🎯 Objetivo

Validar que el Notification Service funciona correctamente:
- ✅ Se conecta a RabbitMQ
- ✅ Consume mensajes de las colas
- ✅ Envía notificaciones a Slack
- ✅ Health checks funcionan
- ✅ Tests unitarios pasan

## 🚀 Setup Rápido (5 minutos)

### Prerequisitos

- Node.js 18+ instalado
- Docker instalado (para RabbitMQ)
- Slack Bot Token (ver abajo cómo obtenerlo)

### Paso 1: RabbitMQ con Docker

```bash
# Levantar RabbitMQ standalone
docker run -d \
  --name rabbitmq-test \
  -p 5672:5672 \
  -p 15672:15672 \
  -e RABBITMQ_DEFAULT_USER=guest \
  -e RABBITMQ_DEFAULT_PASS=guest \
  rabbitmq:3-management-alpine

# Verificar que está corriendo
docker ps | grep rabbitmq

# Acceder al management UI (opcional)
# http://localhost:15672
# user: guest, pass: guest
```

### Paso 2: Configurar Slack Bot

#### Opción A: Bot Real (Recomendado)

1. Ir a https://api.slack.com/apps
2. Click **Create New App** → **From scratch**
3. Nombre: `WLSB Notification Bot`
4. Seleccionar tu workspace
5. En **OAuth & Permissions**, agregar scopes:
   - `chat:write`
   - `chat:write.public`
6. Instalar app en tu workspace
7. Copiar **Bot User OAuth Token** (empieza con `xoxb-`)
8. Crear canal `#rentabilidad` en Slack
9. Invitar el bot: `/invite @WLSB Notification Bot`

#### Opción B: Mock Slack (Solo Tests Unitarios)

Si no tienes Slack, puedes ejecutar solo los tests unitarios (no envía mensajes reales):

```bash
# Los tests unitarios mockean Slack, no necesitas token real
npm test
```

### Paso 3: Configurar Variables de Entorno

```bash
cd notification-service

# Copiar template
cp .env.example .env

# Editar .env
nano .env
```

**Contenido de `.env`:**
```env
PORT=3001
NODE_ENV=development

RABBITMQ_URL=amqp://guest:guest@localhost:5672
RABBITMQ_QUEUE=notifications.queue
RABBITMQ_EXCHANGE=events.topic

# Pegar tu token de Slack aquí
SLACK_TOKEN=xoxb-tu-token-aqui
SLACK_CHANNEL=rentabilidad
```

### Paso 4: Instalar y Arrancar

```bash
# Instalar dependencias
npm install

# Opción 1: Modo desarrollo (hot-reload)
npm run dev

# Opción 2: Build y producción
npm run build
npm start
```

**Salida esperada:**
```
🚀 Starting Notification Service...
Environment: development

📱 Initializing Slack Adapter...
[Slack] Connected as bot: WLSB Notification Bot

🐰 Initializing RabbitMQ Consumer...
[RabbitMQ] Connecting to amqp://localhost:5672...
[RabbitMQ] Connected successfully
[RabbitMQ] Queue: notifications.queue
[RabbitMQ] Listening to routing keys: result.set, week.report

✅ Notification Service is running!
   - HTTP Server: http://localhost:3001
   - Health Check: http://localhost:3001/api/v1/health
   - RabbitMQ Queue: notifications.queue
   - Slack Channel: #rentabilidad

👂 Listening for notifications...
```

## 🧪 Probar Funcionalidad

### Test 1: Health Check

```bash
curl http://localhost:3001/api/v1/health
```

**Respuesta esperada:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-31T12:00:00.000Z",
  "checks": {
    "rabbitmq": {
      "status": "up",
      "details": {
        "connected": true,
        "queue": "notifications.queue"
      }
    },
    "adapters": [
      {
        "adapter": "SlackAdapter",
        "healthy": true
      }
    ]
  }
}
```

### Test 2: Publicar Mensaje de Evento (REQ10)

#### Opción A: Script Incluido

```bash
npm run test:publish
```

#### Opción B: Comando Manual

```bash
# Instalar rabbitmqadmin (solo primera vez)
wget http://localhost:15672/cli/rabbitmqadmin
chmod +x rabbitmqadmin
sudo mv rabbitmqadmin /usr/local/bin/

# Publicar Event Report
rabbitmqadmin publish \
  exchange=events.topic \
  routing_key=result.set \
  payload='{"eventId":"evt_test_001","homeTeam":"Real Madrid","awayTeam":"Barcelona","result":"2-1","betsReceived":1523,"betsWon":412,"totalStaked":45600.00,"totalPaid":38200.00,"profit":7400.00,"profitMargin":16.23}'
```

**Resultado:**
- ✅ Logs del service muestran el mensaje recibido
- ✅ Mensaje aparece en Slack canal `#rentabilidad`
- ✅ Formato profesional con emojis y colores

### Test 3: Publicar Reporte Semanal (REQ11)

```bash
# Con rabbitmqadmin
rabbitmqadmin publish \
  exchange=events.topic \
  routing_key=week.report \
  payload='{"weekStart":"2025-10-24","weekEnd":"2025-10-31","totalEvents":87,"finishedEvents":65,"upcomingEvents":22,"totalBets":12455,"winningBets":4821,"totalStaked":456700.00,"totalPaid":389200.00,"profit":67500.00,"profitMargin":14.78}'
```

**Resultado:**
- ✅ Mensaje de reporte semanal en Slack
- ✅ Estadísticas completas mostradas

### Test 4: Tests Unitarios

```bash
# Ejecutar todos los tests
npm test

# Con coverage
npm run test:coverage

# Watch mode (útil durante desarrollo)
npm run test:watch
```

**Coverage esperado:**
```
--------------------|---------|----------|---------|---------|
File                | % Stmts | % Branch | % Funcs | % Lines |
--------------------|---------|----------|---------|---------|
All files           |   85.23 |    78.45 |   89.12 |   84.67 |
 adapters           |   92.31 |    85.71 |   95.00 |   91.89 |
  SlackAdapter.ts   |   92.31 |    85.71 |   95.00 |   91.89 |
 infrastructure     |   88.46 |    82.35 |   90.00 |   87.93 |
  RabbitMQConsumer  |   88.46 |    82.35 |   90.00 |   87.93 |
 services           |   94.12 |    88.89 |   92.86 |   93.75 |
  NotificationSvc   |   94.12 |    88.89 |   92.86 |   93.75 |
--------------------|---------|----------|---------|---------|

Test Suites: 3 passed, 3 total
Tests:       30 passed, 30 total
```

## 📊 Verificar Mensajes en Slack

Después de publicar mensajes, verifica en Slack:

### Event Report (result.set)
Debe mostrar:
- 💰 Header "Event Result Report"
- Match: Team vs Team
- Result: X-Y
- Bets statistics
- Profit con color verde/rojo
- Profit margin

### Weekly Report (week.report)
Debe mostrar:
- 📊 Header "Weekly Profitability Report"
- Week period
- Events summary
- Betting summary
- Total profit y margin

## 🐛 Troubleshooting

### Error: "ECONNREFUSED" (RabbitMQ)

**Causa:** RabbitMQ no está corriendo

**Solución:**
```bash
docker ps | grep rabbitmq
docker start rabbitmq-test
```

### Error: "invalid_auth" (Slack)

**Causa:** Token de Slack inválido

**Solución:**
1. Verificar que el token empiece con `xoxb-`
2. Verificar que la app esté instalada en el workspace
3. Regenerar token si es necesario

### Error: "channel_not_found" (Slack)

**Causa:** Canal no existe o bot no invitado

**Solución:**
```bash
# En Slack:
/invite @WLSB Notification Bot
```

### Mensaje no llega a Slack

**Debug:**
1. Verificar logs del service: ¿Muestra "Message received"?
2. Verificar RabbitMQ Management UI: ¿Mensaje en la cola?
3. Verificar health check: ¿Slack healthy?

```bash
# Ver logs del service
docker logs -f notification-service

# Ver cola en RabbitMQ
rabbitmqadmin list queues
```

### Tests fallan con timeout

**Solución:**
```bash
# Aumentar timeout en jest.config.js
# testTimeout: 10000 → 20000
```

## 🔍 Monitoreo

### Logs del Service

```bash
# Ver logs en tiempo real
npm run dev

# En producción
pm2 logs notification-service
```

### RabbitMQ Management UI

Acceder a http://localhost:15672

Ver:
- **Queues**: Estado de `notifications.queue`
- **Exchanges**: `events.topic` bindings
- **Connections**: Consumers activos

### Métricas de Slack

Verificar en Slack:
- Número de mensajes enviados
- Rate limiting (50 mensajes/minuto)

## 📈 Pruebas de Carga

### Publicar 100 mensajes

```bash
# Script de carga
for i in {1..100}; do
  rabbitmqadmin publish \
    exchange=events.topic \
    routing_key=result.set \
    payload="{\"eventId\":\"evt_$i\",\"homeTeam\":\"Team A\",\"awayTeam\":\"Team B\",\"result\":\"1-0\",\"betsReceived\":100,\"betsWon\":30,\"totalStaked\":5000,\"totalPaid\":3500,\"profit\":1500,\"profitMargin\":30}"
  echo "Published message $i"
  sleep 0.5
done
```

**Verificar:**
- ✅ Todos los mensajes procesados (ACK en RabbitMQ)
- ✅ No hay mensajes en DLQ
- ✅ Slack recibe todos (respetando rate limit)

## 🎓 Validación del Sprint 1 - Dev 3

### Checklist de Entregables

- [x] **Día 1**: Setup proyecto Notification (8h)
  - [x] RabbitMQ consumer básico
  - [x] Slack SDK integrado
  - [x] Health check funcional

- [x] **Día 2**: Slack Adapter (8h)
  - [x] NotificationService implementado
  - [x] SlackAdapter formatea mensajes
  - [x] Consume `notifications.queue`
  - [x] Test: Mensaje → Slack funciona

- [x] **Día 3**: Tests Unitarios (8h)
  - [x] Jest configurado
  - [x] 30+ tests implementados
  - [x] Coverage >70%
  - [x] CI configurado (GitHub Actions)

- [x] **Día 4**: Postman Collection (6h)
  - [x] Collection completa
  - [x] Variables de entorno
  - [x] Pre-request scripts
  - [x] Documentación

### Comandos de Validación Rápida

```bash
# 1. Tests pasan
npm test

# 2. Coverage >70%
npm run test:coverage

# 3. Health check OK
curl http://localhost:3001/api/v1/health | jq .status
# Debe retornar: "healthy"

# 4. Mensaje llega a Slack
npm run test:publish
# Verificar en Slack canal #rentabilidad
```

## 📚 Referencias

- **Notification Service README**: Ver `../README.md`
- **Arquitectura completa**: Ver `../../wlsb_architecture[1].md`
- **Slack API Docs**: https://api.slack.com/web
- **RabbitMQ Docs**: https://www.rabbitmq.com/documentation.html

## 💡 Próximos Pasos

Una vez validado el Notification Service standalone:

1. **Integrar con Core**: Core publicará eventos reales
2. **Agregar Email Adapter**: Notificaciones por email
3. **Agregar SMS Adapter**: Notificaciones por SMS
4. **Dashboard de métricas**: Prometheus + Grafana

---

**Dev 3** - Sprint 1 Completado ✅  
**Obligatorio**: 315078-289379-283558  
**Fecha**: Octubre 31, 2025
