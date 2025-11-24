# Notification Service (WLSB)

Servicio responsable de consumir eventos desde RabbitMQ y enviar notificaciones (actualmente vía Slack).

Este README explica cómo ejecutar y desarrollar el servicio `notification-service` localmente y dentro de Docker.

**Puerto por defecto:** `3002` (configurable mediante `PORT` en el `.env`).

---

## 🏗️ Arquitectura del servicio

```
┌─────────────────┐
│   RabbitMQ      │
│  Topic Exchange │
│ (events.topic)  │
└────────┬────────┘
         │
         │ routing keys:
         │  - result.set
         │  - week.report
         │  - notification.*
         │
         ▼
┌─────────────────────────────┐
│  RabbitMQConsumer           │
│  (notifications.queue)      │
└──────────┬──────────────────┘
           │
           │ NotificationData
           │
           ▼
┌─────────────────────────────┐
│  NotificationService        │
│  (routing logic)            │
└──────────┬──────────────────┘
           │
           ├────────────┬────────────┐
           │            │            │
           ▼            ▼            ▼
    ┌──────────┐  ┌──────────┐  ┌──────────┐
    │  Slack   │  │  Email   │  │   SMS    │
    │ Adapter  │  │ (future) │  │ (future) │
    └──────────┘  └──────────┘  └──────────┘
```

**Flujo de procesamiento:**
1. RabbitMQ publica evento en topic exchange (`events.topic`)
2. Consumer suscrito a `notifications.queue` recibe el mensaje
3. `NotificationService` identifica tipo de evento y payload
4. Se delega al adaptador correspondiente (ej: `SlackAdapter`)
5. Adaptador formatea y envía notificación al canal destino

---

## 📋 Contenido

- Descripción
- Requisitos
- Variables de entorno
- Ejecución local (desarrollo)
- Ejecución con Docker
- Comandos útiles
- Estructura del proyecto
- Testing

---

## Descripción

`notification-service` es un consumer de RabbitMQ que procesa mensajes de eventos y delega la entrega a adaptadores (por ahora `SlackAdapter`). Está diseñado para ejecutarse como microservicio independiente y puede integrarse con la orquestación `docker-compose` del proyecto principal.

**Tipos de eventos soportados:**
- `result.set` — Reporte de resultado de evento individual (REQ10)
- `week.report` — Reporte semanal de rentabilidad (REQ11)
- `notification.profitability.report` — Reporte de rentabilidad por evento
- `bet_placed` — Notificación de apuesta realizada
- `wallet_loaded` — Notificación de carga de wallet

**Adaptadores disponibles:**
- `SlackAdapter` — Envía notificaciones formateadas a un canal de Slack

---

## Requisitos

- Docker Desktop (opcional para ejecución con contenedores)
- PowerShell (Windows)
- Node.js >= 20 (solo para desarrollo)

---

## Variables de entorno

Copia `.env.example` a `.env` y ajusta las variables:

- `RABBITMQ_URL` — URL de conexión a RabbitMQ (ej: `amqp://wlsb:password@rabbitmq:5672`)
- `RABBITMQ_QUEUE` — Nombre de la cola a consumir (por defecto `notifications.queue`)
- `RABBITMQ_EXCHANGE` — Exchange de tipo topic (por defecto `events.topic`)
- `SLACK_TOKEN` — Token del bot de Slack (xoxb-...)
- `SLACK_CHANNEL` — Canal destino en Slack (sin #, ej: `rentabilidad`)
- `PORT` — Puerto donde escucha el servicio (por defecto `3002`)
- `NODE_ENV` — `development` | `production`

### 🔧 Configuración de Slack Bot (primera vez)

Si no tienes un Slack Bot configurado:

1. Ve a [api.slack.com/apps](https://api.slack.com/apps) y crea una nueva app
2. En **OAuth & Permissions**, añade estos scopes:
   - `chat:write`
   - `chat:write.public`
3. Instala la app en tu workspace
4. Copia el **Bot User OAuth Token** (empieza con `xoxb-`)
5. Crea un canal en Slack (ej: `#rentabilidad`)
6. Invita el bot al canal: `/invite @tu-bot`
7. Pega el token en `.env` como `SLACK_TOKEN`

---

## Ejecución local (desarrollo)

Desde la carpeta `notification-service`:

```powershell
# Instalar dependencias
npm install

# Desarrollo con hot-reload (usa nodemon)
npm run dev

# Compilar TypeScript y ejecutar en producción
npm run build
npm start
```

Logs y salida se muestran en la consola. El archivo principal es `src/index.ts`.

---

## Ejecutar pruebas de publicación de mensajes (script)

Para enviar mensajes de prueba a RabbitMQ (útil para validar integraciones y que Slack reciba notificaciones):

```powershell
# Publicar mensajes de prueba (usa ts-node en dev)
npm run test:publish
```

El script se encuentra en `src/scripts/publishTestMessages.ts` y publica dos mensajes de ejemplo:

1. **Event Report** (`result.set`):
   - Reporte de resultado de un partido (Real Madrid vs Barcelona)
   - Incluye métricas de apuestas, ganancias y rentabilidad

2. **Weekly Report** (`week.report`):
   - Reporte semanal agregado de eventos y rentabilidad
   - Incluye total de eventos, apuestas y profit margin

Después de ejecutar el script, verifica:
- Los logs de `notification-service` para confirmar que procesó los mensajes
- El canal de Slack configurado para ver las notificaciones formateadas

---

## Ejecución con Docker / docker-compose

En el contexto del repositorio raíz hay un `docker-compose.yml` que orquesta todos los servicios. Para levantar sólo `notification-service` y sus dependencias:

```powershell
# Desde la raíz del repo
docker-compose -f docker-compose.yml up -d redis mysql mongodb rabbitmq notification-service

# Ver logs del servicio
docker-compose -f docker-compose.yml logs -f notification-service
```

Si prefieres levantar todo el stack:

```powershell
docker-compose -f docker-compose.yml up -d
```

Para detener y remover contenedores y volúmenes:

```powershell
docker-compose -f docker-compose.yml down -v
```

---

## Healthcheck

El servicio expone un endpoint de salud en `/api/v1/health`. Por defecto:

```powershell
Invoke-RestMethod -Uri http://localhost:3002/api/v1/health
```

**Respuesta esperada:**
```json
{
  "status": "ok",
  "timestamp": "2025-11-24T10:30:00.000Z",
  "service": "notification-service",
  "adapters": {
    "slack": "healthy"
  },
  "rabbitmq": {
    "connected": true,
    "queue": "notifications.queue"
  }
}
```

(Ajusta el puerto si modificaste `PORT` en `.env`).

---

## Comandos útiles

### NPM Scripts

- `npm run dev` — Desarrollo con hot-reload (nodemon)
- `npm run build` — Compilar TypeScript a `dist/`
- `npm start` — Ejecutar build compilado (producción)
- `npm test` — Ejecutar tests unitarios
- `npm run test:watch` — Tests en modo watch
- `npm run test:coverage` — Generar reporte de cobertura
- `npm run test:publish` — Enviar mensajes de prueba a RabbitMQ
- `npm run lint` — Linter (ESLint)
- `npm run format` — Formatear código (Prettier)

### Docker

```powershell
# Build imagen local
docker build -t notification-service:local .

# Ejecutar contenedor standalone
docker run -p 3002:3002 --env-file .env notification-service:local

# Ver logs del servicio en docker-compose
docker-compose -f ../docker-compose.yml logs -f notification-service

# Reiniciar servicio
docker-compose -f ../docker-compose.yml restart notification-service

# Acceder al contenedor (debug)
docker exec -it notification-service sh
```

### RabbitMQ Management

Accede a la interfaz web de RabbitMQ para inspeccionar queues, exchanges y mensajes:

```
URL: http://localhost:15672
Usuario: wlsb
Password: wlsb_rabbitmq_password
```

**Queues relevantes:**
- `notifications.queue` — Cola consumida por este servicio

**Exchanges:**
- `events.topic` — Exchange de tipo topic para eventos

---

## Estructura principal

```
notification-service/
├── src/
│   ├── adapters/         # Integraciones (SlackAdapter)
│   ├── api/              # Routers HTTP (health, etc.)
│   ├── config/           # Configuración (env, constantes)
│   ├── infrastructure/   # Consumers / conexiones a RabbitMQ
│   ├── scripts/          # Scripts de soporte (publishTestMessages)
│   └── services/         # Lógica de notificaciones
├── .env.example
├── Dockerfile
├── package.json
└── tsconfig.json
```

---

## 📨 Ejemplos de payloads soportados

### Event Report (`result.set`)

```json
{
  "eventId": "evt_001",
  "homeTeam": "Real Madrid",
  "awayTeam": "Barcelona",
  "result": "2-1",
  "betsReceived": 1523,
  "betsWon": 412,
  "totalStaked": 45600.0,
  "totalPaid": 38200.0,
  "profit": 7400.0,
  "profitMargin": 16.23
}
```

**Routing key:** `result.set`

### Weekly Report (`week.report`)

```json
{
  "weekStart": "2025-10-24",
  "weekEnd": "2025-10-31",
  "totalEvents": 87,
  "finishedEvents": 65,
  "upcomingEvents": 22,
  "totalBets": 12455,
  "winningBets": 4821,
  "totalStaked": 456700.0,
  "totalPaid": 389200.0,
  "profit": 67500.0,
  "profitMargin": 14.78
}
```

**Routing key:** `week.report`

### Profitability Report (`notification.profitability.report`)

```json
{
  "event": {
    "id": "evt_001",
    "externalId": "ext_123",
    "homeTeam": "Manchester United",
    "awayTeam": "Liverpool",
    "league": "Premier League",
    "startTime": "2025-11-24T15:00:00Z",
    "result": { "home": 2, "away": 1 },
    "winningOption": "home"
  },
  "metrics": {
    "totalBets": 850,
    "winningBets": 320,
    "losingBets": 530,
    "totalStaked": 85000.0,
    "totalPaidOut": 64000.0,
    "profitability": 21000.0,
    "profitMargin": "24.71"
  },
  "timestamp": "2025-11-24T17:30:00Z"
}
```

**Routing key:** `notification.profitability.report`

---

## 🧪 Testing

- **Unit tests** con `jest`: `npm test`
- **Test coverage**: `npm run test:coverage`
- **Test watch mode**: `npm run test:watch`
- **Test de integración**: levantar RabbitMQ y ejecutar `npm run test:publish` para verificar que los mensajes sean procesados y enviados a Slack.

**Flujo de testing E2E recomendado:**

1. Levantar RabbitMQ (via docker-compose o standalone)
2. Configurar `.env` con credenciales válidas de Slack
3. Ejecutar el servicio: `npm run dev`
4. En otra terminal, publicar mensajes de prueba: `npm run test:publish`
5. Verificar logs del servicio y mensajes en Slack

---

## Desarrollo y debugging

- Asegúrate de que `RABBITMQ_URL` apunte a la instancia correcta (en Docker Compose normalmente es `amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672`).
- Revisa los logs con `docker-compose logs -f notification-service` o en local vía consola.
- Para depurar con VSCode, crea una configuración que lance `npm run dev` o el `dist/index.js` después de `npm run build`.

**Logs importantes a monitorear:**
- `📱 Initializing Slack Adapter...` — Conexión exitosa a Slack
- `🐰 Initializing RabbitMQ Consumer...` — Conexión a RabbitMQ
- `📩 [NotificationService] Processing message...` — Procesamiento de eventos
- `✅ [Slack] Sent...` — Confirmación de envío a Slack

**Troubleshooting común:**

| Problema | Causa | Solución |
|----------|-------|----------|
| `Slack adapter not initialized` | Token o channel inválido | Verifica `SLACK_TOKEN` y `SLACK_CHANNEL` en `.env` |
| `Connection refused (RabbitMQ)` | RabbitMQ no está corriendo | Ejecuta `docker-compose up -d rabbitmq` |
| `No messages received` | Queue o exchange no configurado | Verifica `RABBITMQ_QUEUE` y `RABBITMQ_EXCHANGE` |
| `404 channel_not_found` (Slack) | Canal no existe o bot no invitado | Invita el bot al canal en Slack |

---

## Contribuciones

Abrir issues o pull requests para bugs, mejoras o agregar adaptadores (por ejemplo, Email, SMS).

**Extensibilidad:**
El servicio sigue el patrón de adaptadores (`NotificationAdapter` interface), permitiendo agregar nuevos canales de notificación sin modificar la lógica core:

```typescript
// Ejemplo: Crear un nuevo adaptador
class EmailAdapter implements NotificationAdapter {
  async send(type: string, data: NotificationData): Promise<void> {
    // Implementación de envío por email
  }
  
  getName(): string {
    return 'email';
  }
  
  async isHealthy(): Promise<boolean> {
    // Health check del servicio de email
  }
}
```

Para agregar un nuevo adaptador:
1. Crear clase que implemente `NotificationAdapter` en `src/adapters/`
2. Registrar en `src/index.ts` dentro del array `adapters`
3. Actualizar tipos en `src/types/index.ts` si es necesario

---