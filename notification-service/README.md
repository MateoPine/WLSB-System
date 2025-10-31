# Notification Service 📨

Servicio de notificaciones para WLSB (We Love Sports Betting) que consume eventos de RabbitMQ y envía notificaciones a Slack.

## Características

- ✅ Consumer de RabbitMQ con auto-reconnect
- ✅ Integración con Slack SDK
- ✅ Soporte para múltiples adapters (extensible a Email, SMS, etc.)
- ✅ Health checks y readiness probes
- ✅ Graceful shutdown
- ✅ Retry logic con exponential backoff
- ✅ TypeScript con tipado estricto

## Arquitectura

### Adapter Pattern

El servicio utiliza el patrón Adapter para desacoplar la lógica de negocio de las implementaciones específicas de cada canal de notificación:

```
NotificationService
    ├── SlackAdapter (implementado)
    ├── EmailAdapter (futuro)
    └── SMSAdapter (futuro)
```

### Flujo de Mensajes

```
RabbitMQ (events.topic exchange)
    ├─ result.set  → Event Report (REQ10)
    └─ week.report → Weekly Report (REQ11)
         ↓
RabbitMQConsumer
         ↓
NotificationService
         ↓
SlackAdapter → Slack API → Canal #rentabilidad
```

## Requisitos

- Node.js >= 18.x
- RabbitMQ >= 3.x
- Slack Bot Token (con permisos de `chat:write`)

## Instalación

```bash
# Instalar dependencias
npm install

# Copiar archivo de configuración
cp .env.example .env

# Editar .env con tus credenciales
nano .env
```

## Configuración

Crear archivo `.env` con las siguientes variables:

```env
# RabbitMQ Configuration
RABBITMQ_URL=amqp://guest:guest@localhost:5672
RABBITMQ_QUEUE=notifications.queue
RABBITMQ_EXCHANGE=events.topic

# Slack Configuration
SLACK_TOKEN=xoxb-your-slack-bot-token
SLACK_CHANNEL=rentabilidad

# Server Configuration
PORT=3001
NODE_ENV=development
```

### Obtener Slack Token

1. Ir a [Slack API Apps](https://api.slack.com/apps)
2. Crear una nueva app o seleccionar una existente
3. En "OAuth & Permissions", agregar scopes:
   - `chat:write`
   - `chat:write.public`
4. Instalar la app en tu workspace
5. Copiar el "Bot User OAuth Token" (empieza con `xoxb-`)
6. Invitar el bot al canal `#rentabilidad`: `/invite @tu-bot`

## Uso

### Desarrollo

```bash
# Modo desarrollo con hot-reload
npm run dev
```

### Producción

```bash
# Compilar TypeScript
npm run build

# Ejecutar
npm start
```

### Testing

```bash
# Ejecutar todos los tests
npm test

# Watch mode
npm run test:watch

# Con coverage
npm run test:coverage
```

## Endpoints HTTP

### Health Check

Verifica la salud del servicio (RabbitMQ + Slack):

```bash
curl http://localhost:3001/api/v1/health
```

Respuesta:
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

### Readiness Probe

Verifica si el servicio está listo para recibir mensajes:

```bash
curl http://localhost:3001/api/v1/ready
```

### Info

Información del servicio:

```bash
curl http://localhost:3001/api/v1/info
```

## Tipos de Notificaciones

### Event Report (REQ10)

Enviado cuando se establece el resultado de un evento deportivo.

**Routing Key:** `result.set`

**Payload:**
```json
{
  "eventId": "evt_123",
  "homeTeam": "Nacional",
  "awayTeam": "Peñarol",
  "result": "2-1",
  "betsReceived": 1523,
  "betsWon": 412,
  "totalStaked": 45600.00,
  "totalPaid": 38200.00,
  "profit": 7400.00,
  "profitMargin": 16.23
}
```

### Weekly Report (REQ11)

Enviado semanalmente con estadísticas de rentabilidad.

**Routing Key:** `week.report`

**Payload:**
```json
{
  "weekStart": "2025-11-17",
  "weekEnd": "2025-11-24",
  "totalEvents": 87,
  "finishedEvents": 65,
  "upcomingEvents": 22,
  "totalBets": 12455,
  "winningBets": 4821,
  "totalStaked": 456700.00,
  "totalPaid": 389200.00,
  "profit": 67500.00,
  "profitMargin": 14.78
}
```

## Testing Manual

### Publicar mensaje de prueba a RabbitMQ

```bash
# Instalar rabbitmqadmin
wget http://localhost:15672/cli/rabbitmqadmin
chmod +x rabbitmqadmin
sudo mv rabbitmqadmin /usr/local/bin/

# Publicar Event Report
rabbitmqadmin publish exchange=events.topic routing_key=result.set payload='{"eventId":"evt_test_123","homeTeam":"Test Home","awayTeam":"Test Away","result":"2-1","betsReceived":100,"betsWon":30,"totalStaked":5000.00,"totalPaid":3500.00,"profit":1500.00,"profitMargin":30.0}'

# Publicar Weekly Report
rabbitmqadmin publish exchange=events.topic routing_key=week.report payload='{"weekStart":"2025-10-24","weekEnd":"2025-10-31","totalEvents":50,"finishedEvents":40,"upcomingEvents":10,"totalBets":5000,"winningBets":1500,"totalStaked":250000.00,"totalPaid":200000.00,"profit":50000.00,"profitMargin":20.0}'
```

## Estructura del Proyecto

```
notification-service/
├── src/
│   ├── adapters/           # Notification adapters
│   │   └── SlackAdapter.ts
│   ├── api/                # HTTP endpoints
│   │   └── healthRouter.ts
│   ├── config/             # Configuration
│   │   └── index.ts
│   ├── infrastructure/     # External integrations
│   │   └── RabbitMQConsumer.ts
│   ├── services/           # Business logic
│   │   └── NotificationService.ts
│   ├── types/              # TypeScript types
│   │   └── index.ts
│   └── index.ts            # Main entry point
├── tests/                  # Unit and integration tests
├── .env.example            # Environment variables template
├── .gitignore
├── package.json
├── tsconfig.json
├── nodemon.json
└── README.md
```

## Logs

El servicio incluye logging estructurado:

```
🚀 Starting Notification Service...
Environment: development

📱 Initializing Slack Adapter...
[Slack] Connected as bot: wlsb-bot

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

[RabbitMQ] Received message with routing key: result.set
[NotificationService] Processing message with routing key: result.set
[NotificationService] Sending event report...
[NotificationService] Sending to SlackAdapter...
[Slack] Event report sent for evt_123
[NotificationService] Successfully sent to SlackAdapter
[RabbitMQ] Message processed successfully in 245ms
```

## Deployment

### Docker

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 3001

CMD ["npm", "start"]
```

### Docker Compose

```yaml
notification-service:
  build: ./notification-service
  environment:
    - RABBITMQ_URL=amqp://rabbitmq:5672
    - SLACK_TOKEN=${SLACK_TOKEN}
    - SLACK_CHANNEL=rentabilidad
  depends_on:
    - rabbitmq
  restart: unless-stopped
```

## Troubleshooting

### RabbitMQ no conecta

1. Verificar que RabbitMQ esté corriendo: `docker ps | grep rabbitmq`
2. Verificar la URL en `.env`
3. Verificar logs: `docker logs notification-service`

### Slack no recibe mensajes

1. Verificar que el token sea válido
2. Verificar que el bot esté invitado al canal
3. Verificar permisos del bot (`chat:write`)
4. Ver logs de Slack: `console.log` muestra el error exacto

### Mensajes no se procesan

1. Verificar que la queue esté bindeada: `rabbitmqadmin list bindings`
2. Verificar routing keys
3. Verificar formato del payload JSON

## Contribución

Dev 3 - Notification + Testing Base 📊

## Licencia

MIT
