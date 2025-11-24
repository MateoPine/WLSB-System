# ⚽ LSO Generator - Live Sports Oracle Generator

Generador inteligente de fixtures deportivos usando **Google Gemini AI** con actualización de odds en tiempo real para el sistema WLSB.

**Características**: Generación semanal automatizada + Simulación en vivo + Publicación RabbitMQ

---

## 📋 Descripción

El LSO Generator es el componente de generación de datos del sistema WLSB. Utiliza **Google Gemini AI** para crear fixtures deportivos realistas y simula partidos en vivo con actualización de odds cada 60 segundos.

### Responsabilidades Principales

- **Generación Semanal**: Crea 20 fixtures de fútbol cada lunes a las 2 AM
- **Simulación en Vivo**: Simula goles y eventos cada 60 segundos
- **Cálculo Dinámico de Odds**: Ajusta odds basado en resultado parcial
- **Publicación a RabbitMQ**: Envía fixtures y actualizaciones al LSO Adapter
- **Cleanup Automático**: Elimina fixtures antiguos (retención configurable)
- **HTTP API**: Expone endpoints para generación manual y monitoreo

---

## 🏗️ Arquitectura

### Flujo del Sistema

```
┌─────────────────────────────────────────────────────────────┐
│              LSO GENERATOR (Puerto 3004)                    │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Cron Jobs (node-cron)                               │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  • Generación Semanal: Lunes 2 AM                    │  │
│  │  • Cleanup: Lunes 1 AM (antes de generación)         │  │
│  └──────────────────┬───────────────────────────────────┘  │
│                     │                                       │
│                     ▼                                       │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Fixture Generator Service                           │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  1. Prompt a Google Gemini AI                        │  │
│  │  2. Genera 20 fixtures realistas                     │  │
│  │  3. Valida con Zod schemas                           │  │
│  │  4. Guarda en ./generated/                           │  │
│  │  5. Publica a lso.generator.output.queue             │  │
│  └──────────────────┬───────────────────────────────────┘  │
│                     │                                       │
│                     ▼                                       │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Odds Updater (cada 60 segundos)                     │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  1. Lee fixtures activos del disco                   │  │
│  │  2. Simula eventos (goles, tarjetas)                 │  │
│  │  3. Calcula nuevos odds basado en marcador           │  │
│  │  4. Publica a lso.generator.output.queue             │  │
│  └──────────────────┬───────────────────────────────────┘  │
│                     │                                       │
└─────────────────────┼───────────────────────────────────────┘
                      │
                      ▼
          ┌───────────────────────┐
          │      RabbitMQ         │
          │  lso.generator.output │
          └───────────┬───────────┘
                      │
                      ▼
          ┌───────────────────────┐
          │    LSO Adapter        │
          │  (Procesa y firma)    │
          └───────────────────────┘
```

### Componentes del Servicio

| Componente | Descripción | Frecuencia |
|------------|-------------|------------|
| **HTTP Server** | Express API (puerto 3004) | Siempre activo |
| **Fixture Generator** | Gemini AI para crear fixtures | Lunes 2 AM (cron) |
| **Odds Updater** | Simula partidos en vivo | Cada 60 segundos |
| **Match State Service** | Calcula estado del partido | Por evento |
| **Odds Calculator** | Ajusta odds dinámicamente | Por actualización |
| **Cleanup Service** | Elimina fixtures viejos | Lunes 1 AM (cron) |
| **RabbitMQ Publisher** | Publica a exchange | Por evento |

---

## ✨ Características

- ✅ **Google Gemini AI**: Generación realista de fixtures con IA (GRATIS)
- ✅ **Solo Fútbol**: Equipos y ligas reales de las principales competiciones
- ✅ **Simulación en Vivo**: Goles, tarjetas y eventos cada 60s
- ✅ **Odds Dinámicos**: Cálculo basado en resultado parcial y tiempo
- ✅ **RabbitMQ Integration**: Publicación automática a exchange
- ✅ **Cron Jobs**: Generación semanal y cleanup automatizados
- ✅ **HTTP API**: Endpoints para gestión manual
- ✅ **TypeScript**: Tipos estrictos con Zod validation
- ✅ **Escalable**: Configurable vía variables de entorno
- ✅ **Observabilidad**: Health checks y métricas

---

## 🚀 Inicio Rápido

### Prerrequisitos

- Node.js 18+
- RabbitMQ 3.12 (opcional, para integración completa)
- Google Gemini API Key (GRATIS)

### Instalación

```bash
# 1. Instalar dependencias
cd lso-generator
npm install

# 2. Configurar variables de entorno
cp .env.example .env
```

### Configuración (.env)

```bash
# Google Gemini AI
GEMINI_API_KEY=your-gemini-api-key  # Obtener gratis en https://aistudio.google.com/app/apikey

# RabbitMQ (para publicar fixtures)
RABBITMQ_URL=amqp://wlsb:wlsb_rabbitmq_password@rabbitmq:5672
RABBITMQ_EXCHANGE=lso.generator.output
RABBITMQ_QUEUE=lso.generator.output.queue

# Scheduler configuration
# Cron format: minute hour day-of-month month day-of-week
FIXTURE_GENERATION_CRON=0 2 * * 1  # Lunes a las 2 AM
CLEANUP_CRON=0 1 * * 1              # Lunes a las 1 AM (antes de generación)

# Retention policy
RETENTION_DAYS=14  # Días para mantener fixtures antiguos

# Odds updater interval
ODDS_UPDATE_INTERVAL_SECONDS=60  # Actualizar cada 60 segundos

# Fixtures generation
EVENTS_PER_WEEK=20  # Número de fixtures a generar

# Output directory
OUTPUT_DIR=/app/generated  # Directorio para guardar JSON

# HTTP Server
PORT=3004
NODE_ENV=production
```

### Ejecución

```bash
# Desarrollo (HTTP server + schedulers)
npm run dev

# Producción (HTTP server + schedulers)
npm start

# Solo generar fixtures (una vez)
npm run generate

# Solo actualizar odds (una vez)
npm run update-odds-once

# Cleanup manual
npm run cleanup

# Con Docker Compose (recomendado)
docker-compose up lso-generator
```

---

## 📍 Endpoints HTTP

### GET /health

Health check del servicio con estado de dependencias.

**Respuesta:**
```json
{
  "status": "healthy",
  "timestamp": "2025-01-15T10:00:00.000Z",
  "uptime": 3600,
  "services": {
    "gemini": true,
    "rabbitmq": true,
    "filesystem": true
  }
}
```

### GET /info

Información sobre fixtures activos y próximas generaciones.

**Respuesta:**
```json
{
  "timestamp": "2025-01-15T10:00:00.000Z",
  "activeFixtures": 20,
  "nextGeneration": "2025-01-20T02:00:00.000Z",
  "nextCleanup": "2025-01-20T01:00:00.000Z",
  "oddsUpdateInterval": 60,
  "retentionDays": 14
}
```

### POST /generate

Genera fixtures manualmente (sin esperar al cron).

**Request:**
```json
{
  "eventsCount": 20
}
```

**Respuesta:**
```json
{
  "success": true,
  "fixtures": 20,
  "file": "/app/generated/fixtures-2025-01-15.json",
  "publishedToQueue": true
}
```

---

## 🔄 Funcionamiento Detallado

### 1️⃣ Generación Semanal de Fixtures

**Trigger**: Cron job cada lunes a las 2 AM (configurable)

**Proceso:**
1. Genera prompt para Gemini AI con contexto de ligas y equipos
2. Gemini responde con 20 fixtures en formato JSON
3. Valida estructura con Zod schemas
4. Guarda en `./generated/fixtures-YYYY-MM-DD.json`
5. Publica mensaje a RabbitMQ (`lso.generator.output.queue`)
6. LSO Adapter consume y procesa

**Ejemplo de Prompt a Gemini:**
```
Genera 20 partidos de fútbol para la próxima semana con las siguientes características:
- Ligas: Premier League, La Liga, Serie A, Bundesliga, Champions League
- Equipos reales de cada liga
- Fechas entre 2025-01-20 y 2025-01-27
- Horarios realistas (sábado/domingo 15:00-21:00, miércoles 19:00-21:00)
- 5 odds por partido: home, draw, away, over_2.5, yes_btts
- Odds realistas basados en fuerza de equipos
- Formato JSON válido
```

**Output (fixtures-YYYY-MM-DD.json):**
```json
{
  "generatedAt": "2025-01-15T02:00:00.000Z",
  "weekStart": "2025-01-20T00:00:00.000Z",
  "weekEnd": "2025-01-27T00:00:00.000Z",
  "eventsCount": 20,
  "fixtures": [
    {
      "event": {
        "eventId": "uuid-v4",
        "sport": "football",
        "league": "Premier League",
        "homeTeam": "Manchester City",
        "awayTeam": "Arsenal",
        "scheduledAt": "2025-01-25T17:30:00Z",
        "venue": "Etihad Stadium",
        "status": "scheduled"
      },
      "odds": [
        { "market": "match_winner", "selection": "home", "odds": 1.95 },
        { "market": "match_winner", "selection": "draw", "odds": 3.60 },
        { "market": "match_winner", "selection": "away", "odds": 3.80 },
        { "market": "over_under", "selection": "over_2.5", "odds": 1.85 },
        { "market": "both_teams_score", "selection": "yes", "odds": 1.70 }
      ]
    }
  ]
}
```

### 2️⃣ Simulación de Partidos en Vivo

**Trigger**: Interval cada 60 segundos (configurable)

**Proceso:**
1. Lee fixtures activos del disco
2. Identifica partidos en horario de juego
3. **Match State Service** simula eventos:
   - Goles (probabilidad basada en minuto)
   - Tarjetas amarillas/rojas
   - Cambios de jugadores
   - Actualización de marcador
4. **Odds Calculator Service** recalcula odds:
   - Si local va ganando → odds local bajan
   - Si hay empate → odds empate bajan
   - Si visitante va ganando → odds visitante bajan
   - Over/Under ajustado por goles marcados y tiempo restante
5. Publica actualización a RabbitMQ

**Ejemplo de Simulación:**

```javascript
// Minuto 15: 0-0
{
  "home": 2.10,
  "draw": 3.40,
  "away": 3.20
}

// Minuto 23: Gol del local (1-0)
{
  "home": 1.45,  // ⬇️ Bajó (favorito)
  "draw": 4.20,  // ⬆️ Subió
  "away": 6.50   // ⬆️ Subió mucho
}

// Minuto 67: Gol del visitante (1-1)
{
  "home": 2.30,  // ⬆️ Subió
  "draw": 2.80,  // ⬇️ Bajó (empate actual)
  "away": 3.50   // ⬆️ Subió menos
}

// Minuto 89: Gol del local (2-1)
{
  "home": 1.10,  // ⬇️ Muy bajo (casi termina)
  "draw": 8.00,  // ⬆️ Muy alto
  "away": 12.00  // ⬆️ Muy alto (poco tiempo)
}
```

**Algoritmo de Cálculo de Odds:**

```javascript
function calculateOdds(homeScore, awayScore, minutesPlayed, totalMinutes) {
  const scoreDiff = homeScore - awayScore;
  const timeRemaining = (totalMinutes - minutesPlayed) / totalMinutes;

  let homeOdds = 2.0;
  let drawOdds = 3.5;
  let awayOdds = 3.0;

  // Ajuste por marcador
  if (scoreDiff > 0) {
    homeOdds *= (1 - scoreDiff * 0.3);
    awayOdds *= (1 + scoreDiff * 0.5);
  } else if (scoreDiff < 0) {
    awayOdds *= (1 + Math.abs(scoreDiff) * 0.3);
    homeOdds *= (1 - Math.abs(scoreDiff) * 0.5);
  }

  // Ajuste por tiempo restante
  const urgencyFactor = 1 - timeRemaining;
  if (scoreDiff !== 0) {
    drawOdds *= (1 + urgencyFactor * 2);
  }

  // Normalizar para que cumplan con probabilidades
  const total = 1/homeOdds + 1/drawOdds + 1/awayOdds;
  const margin = 1.08; // 8% de margen de casa

  return {
    home: Number((margin / (1/homeOdds / total)).toFixed(2)),
    draw: Number((margin / (1/drawOdds / total)).toFixed(2)),
    away: Number((margin / (1/awayOdds / total)).toFixed(2))
  };
}
```

### 3️⃣ Publicación a RabbitMQ

**Exchange**: `lso.generator.output`
**Queue**: `lso.generator.output.queue`
**Routing Key**: `generator.fixtures` o `generator.odds_update`

**Mensaje publicado:**
```json
{
  "type": "weekly_fixtures",
  "timestamp": 1736933400000,
  "data": {
    "generatedAt": "2025-01-15T02:00:00.000Z",
    "weekStart": "2025-01-20T00:00:00.000Z",
    "weekEnd": "2025-01-27T00:00:00.000Z",
    "eventsCount": 20,
    "fixtures": [...]
  }
}
```

**Mensaje de actualización de odds:**
```json
{
  "type": "odds_update",
  "timestamp": 1736934000000,
  "data": {
    "eventId": "uuid-v4",
    "currentScore": {
      "home": 1,
      "away": 0
    },
    "minutesPlayed": 23,
    "updatedOdds": [
      { "market": "match_winner", "selection": "home", "odds": 1.45 },
      { "market": "match_winner", "selection": "draw", "odds": 4.20 },
      { "market": "match_winner", "selection": "away", "odds": 6.50 }
    ]
  }
}
```

### 4️⃣ Cleanup Automático

**Trigger**: Cron job cada lunes a la 1 AM (1 hora antes de generación)

**Proceso:**
1. Lista archivos en `./generated/`
2. Identifica fixtures con antigüedad > RETENTION_DAYS
3. Elimina archivos JSON antiguos
4. Registra estadísticas de limpieza

**Logs:**
```
[Cleanup] Found 45 fixture files
[Cleanup] Deleted 12 files older than 14 days
[Cleanup] Kept 33 files (within retention period)
[Cleanup] Freed 2.4 MB of disk space
```

---

## 🎯 Mercados de Apuestas

Cada partido incluye **5 odds** distribuidos en 3 mercados:

### 1. Match Winner (3 opciones)
- `home`: Victoria del equipo local
- `draw`: Empate
- `away`: Victoria del visitante

### 2. Over/Under 2.5 Goals (1 opción)
- `over_2.5`: Más de 2.5 goles totales
- `under_2.5`: Menos de 2.5 goles totales (implícito)

### 3. Both Teams to Score (1 opción)
- `yes`: Ambos equipos marcan al menos un gol
- `no`: Al menos un equipo no marca (implícito)

---

## ⚽ Ligas Soportadas

- **Premier League** (Inglaterra)
- **La Liga** (España)
- **Serie A** (Italia)
- **Bundesliga** (Alemania)
- **Ligue 1** (Francia)
- **Liga Profesional** (Argentina)
- **Brasileirão** (Brasil)
- **Eredivisie** (Países Bajos)
- **Primeira Liga** (Portugal)
- **UEFA Champions League**
- **UEFA Europa League**

---

## 📁 Estructura del Proyecto

```
lso-generator/
├── src/
│   ├── clients/
│   │   └── geminiClient.ts          # Cliente Google Gemini AI
│   ├── config/
│   │   └── rabbitmq.ts              # Configuración RabbitMQ
│   ├── services/
│   │   ├── fixtureGeneratorService.ts  # Generación con Gemini
│   │   ├── matchStateService.ts        # Simulación de partidos
│   │   └── oddsCalculatorService.ts    # Cálculo dinámico de odds
│   ├── routes/
│   │   ├── health.ts                # GET /health
│   │   ├── info.ts                  # GET /info
│   │   └── generator.ts             # POST /generate
│   ├── scripts/
│   │   ├── generateFixtures.ts      # Script de generación
│   │   ├── oddsUpdater.ts           # Actualizador de odds
│   │   ├── cleanupOldFixtures.ts    # Limpieza automática
│   │   ├── scheduler.ts             # Cron jobs
│   │   ├── updateOddsOnce.ts        # Actualización manual
│   │   └── startAll.ts              # Iniciar todos los servicios
│   ├── types/
│   │   ├── Event.ts                 # Tipos de eventos
│   │   ├── Odds.ts                  # Tipos de odds
│   │   ├── Fixture.ts               # Tipos de fixtures
│   │   ├── WeeklyFixtures.ts        # Estructura semanal
│   │   ├── leagues.ts               # Definición de ligas
│   │   └── index.ts                 # Exports y schemas Zod
│   └── index.ts                     # HTTP Server Express
├── generated/                       # Fixtures generados (JSON)
├── tests/
│   └── fixtureGenerator.test.ts     # Tests unitarios
├── .env.example                     # Template de configuración
├── .gitignore
├── Dockerfile
├── package.json
├── tsconfig.json
├── jest.config.js
└── README.md
```

---

## 🧪 Testing

### Tests Unitarios

```bash
npm test
```

**Coverage incluido:**
- ✅ Generación de fixtures con Gemini
- ✅ Validación de estructura (Zod)
- ✅ Cálculo de odds dinámicos
- ✅ Simulación de estado del partido
- ✅ Validación de rangos de odds
- ✅ UUIDs únicos
- ✅ Fechas válidas

### Tests de Integración

```bash
# Con Docker Compose
docker-compose up -d rabbitmq
npm run test:integration
```

### Testing Manual

```bash
# 1. Generar fixtures (sin RabbitMQ)
npm run generate

# 2. Ver fixtures generados
cat generated/fixtures-*.json

# 3. Actualizar odds una vez
npm run update-odds-once

# 4. Ver fixtures actualizados
cat generated/fixtures-*.json

# 5. Cleanup manual
npm run cleanup
```

---

## 🐛 Troubleshooting

### Error: "Missing GEMINI_API_KEY"

**Causa:** API key no configurada.

**Solución:**
```bash
# 1. Obtener API key GRATIS
# https://aistudio.google.com/app/apikey

# 2. Configurar en .env
echo "GEMINI_API_KEY=tu-api-key-aqui" >> .env

# 3. Reiniciar servicio
npm restart
```

### Error: "No JSON found in Gemini response"

**Causa:** Gemini respondió con texto antes del JSON.

**Solución:** El código extrae JSON automáticamente con regex. Si persiste:
```bash
# Reintentar generación
npm run generate
```

### Error: "RabbitMQ connection failed"

**Causa:** RabbitMQ no está disponible.

**Solución:**
```bash
# Verificar RabbitMQ
docker ps | grep rabbitmq

# Iniciar RabbitMQ
docker-compose up -d rabbitmq

# El servicio funciona sin RabbitMQ (solo guarda en disco)
```

### Warning: "No active fixtures to update"

**Causa:** No hay fixtures en horario de juego.

**Acción:** Comportamiento normal. El updater espera fixtures activos.

### Error: "Retention cleanup failed"

**Causa:** Permisos de escritura en `./generated/`.

**Solución:**
```bash
# Verificar permisos
ls -la generated/

# Dar permisos (si es necesario)
chmod 755 generated/
```

---

## 💡 Scripts Útiles

```bash
# Desarrollo
npm run dev              # HTTP server + schedulers + hot-reload

# Producción
npm start                # HTTP server + schedulers
npm run build            # Compilar TypeScript

# Generación manual
npm run generate         # Generar fixtures (una vez)
npm run update-odds-once # Actualizar odds (una vez)
npm run cleanup          # Limpiar fixtures viejos

# Schedulers (cron jobs)
npm run scheduler        # Solo cron jobs (generación + cleanup)

# Odds updater
npm run start-odds-updater  # Solo actualizador de odds (loop)

# Testing
npm test                 # Tests unitarios
npm test -- --coverage   # Con coverage
```

---

## 🔧 Configuración Avanzada

### Ajustar Frecuencia de Generación

```env
# Cada lunes a las 2 AM
FIXTURE_GENERATION_CRON=0 2 * * 1

# Cada día a las 3 AM (para testing)
FIXTURE_GENERATION_CRON=0 3 * * *

# Cada hora (para desarrollo)
FIXTURE_GENERATION_CRON=0 * * * *
```

**Formato Cron:**
```
┌───────────── minuto (0-59)
│ ┌───────────── hora (0-23)
│ │ ┌───────────── día del mes (1-31)
│ │ │ ┌───────────── mes (1-12)
│ │ │ │ ┌───────────── día de la semana (0-6, 0=domingo)
│ │ │ │ │
* * * * *
```

### Ajustar Frecuencia de Odds

```env
# Cada 60 segundos (default)
ODDS_UPDATE_INTERVAL_SECONDS=60

# Cada 30 segundos (más realista)
ODDS_UPDATE_INTERVAL_SECONDS=30

# Cada 2 minutos (menos carga)
ODDS_UPDATE_INTERVAL_SECONDS=120
```

### Ajustar Retención de Fixtures

```env
# Mantener 14 días (default)
RETENTION_DAYS=14

# Mantener 30 días
RETENTION_DAYS=30

# Mantener solo 7 días
RETENTION_DAYS=7
```

### Ajustar Número de Fixtures

```env
# 20 fixtures por semana (default)
EVENTS_PER_WEEK=20

# 50 fixtures por semana (más datos)
EVENTS_PER_WEEK=50

# 10 fixtures por semana (testing)
EVENTS_PER_WEEK=10
```

---

## 📈 Métricas y Monitoreo

### Métricas Expuestas

| Métrica | Endpoint | Descripción |
|---------|----------|-------------|
| Health Status | `/health` | Estado de Gemini, RabbitMQ y filesystem |
| Info | `/info` | Fixtures activos, próximas generaciones |

### Monitoreo Recomendado

1. **HTTP Health Checks**:
   ```bash
   curl http://localhost:3004/health
   ```

2. **RabbitMQ Management UI**:
   - http://localhost:15672
   - Ver queue `lso.generator.output.queue`
   - Monitorear publish rate

3. **Logs**:
   ```bash
   docker logs -f lso-generator
   ```

4. **Filesystem**:
   ```bash
   # Ver fixtures generados
   ls -lh generated/

   # Contar fixtures
   cat generated/fixtures-*.json | jq '.eventsCount'
   ```

---

## 📊 Flujo Completo del Sistema

```
┌──────────────────────────────────────────────────────────────┐
│                   LSO GENERATOR                              │
│  ⏰ Lunes 2 AM: Genera 20 fixtures con Gemini AI            │
│  🔄 Cada 60s: Simula goles y actualiza odds                 │
│  🧹 Lunes 1 AM: Limpia fixtures antiguos                    │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        │ Publica a RabbitMQ
                        ▼
┌──────────────────────────────────────────────────────────────┐
│  RABBITMQ - lso.generator.output.queue                      │
│  • weekly_fixtures (lunes 2 AM)                             │
│  • odds_update (cada 60s por fixture activo)                │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        │ Consume
                        ▼
┌──────────────────────────────────────────────────────────────┐
│              LSO ADAPTER WORKER                              │
│  1. Valida schema con Zod                                   │
│  2. Deduplica con Redis                                     │
│  3. Mapea al formato interno                                │
│  4. Firma con JWS (RS256)                                   │
│  5. Publica a lso.incoming.queue                            │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│                 CORE LSO WORKERS (×2)                        │
│  • Verifica JWS                                             │
│  • Persiste en MySQL                                        │
│  • Publica odds.updated a Web API                           │
└───────────────────────┬──────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────────────┐
│                      WEB API                                 │
│  • Broadcast SSE a clientes                                 │
│  • Actualiza cache Redis                                    │
└──────────────────────────────────────────────────────────────┘
```

---

## 🆓 Google Gemini AI - API Key GRATIS

### ¿Cómo Obtener tu API Key?

1. Ve a **Google AI Studio**: https://aistudio.google.com/app/apikey
2. Inicia sesión con tu cuenta de Google
3. Haz clic en **"Create API Key"**
4. Copia tu API key
5. Pégala en `.env`:
   ```env
   GEMINI_API_KEY=AIzaSy...
   ```

### Límites Gratuitos

| Límite | Valor | Suficiente para WLSB |
|--------|-------|----------------------|
| **Requests por minuto** | 15 | ✅ Sí (1 generación/semana) |
| **Tokens por día** | 1,000,000 | ✅ Sí (~2000 tokens/generación) |
| **Tokens por request** | 32,000 | ✅ Sí (~1500 tokens/request) |
| **Costo** | $0.00 | ✅ GRATIS |

### ¿Por qué Gemini y no OpenAI/Claude?

| Aspecto | Gemini | OpenAI GPT-4 | Claude |
|---------|--------|--------------|--------|
| **Costo** | **GRATIS** | $0.01/1K tokens | $0.015/1K tokens |
| **Límite diario** | 1M tokens | Depende del plan | Depende del plan |
| **Calidad JSON** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| **Conoce equipos** | ✅ Sí | ✅ Sí | ✅ Sí |
| **Velocidad** | Rápido | Rápido | Rápido |

---

## 📝 Notas de Desarrollo

### ¿Por qué simular partidos en vivo?

- **Realismo**: Los odds cambian en partidos reales
- **Testing**: Permite probar actualizaciones en tiempo real
- **Demostración**: Muestra capacidad del sistema SSE

### ¿Cómo se calculan los odds dinámicos?

```javascript
// Factores considerados:
1. Marcador actual (scoreDiff)
2. Tiempo transcurrido (minutesPlayed)
3. Tiempo restante (timeRemaining)
4. Urgencia (endgame factor)
5. Margen de casa (8%)

// Ejemplo:
// 1-0 al minuto 85 → home: 1.10, draw: 8.00, away: 12.00
// Poco tiempo para empatar/remontar
```

### ¿Por qué usar archivos JSON locales?

- **Persistencia**: Sobrevive a reinicios del contenedor
- **Debugging**: Fácil inspección manual
- **Testing**: No requiere RabbitMQ para funcionar
- **Volúmenes**: Docker monta `./generated` como volumen

---

## 🙋 Preguntas Frecuentes

### ¿Es realmente gratis?

Sí, Google AI Studio ofrece acceso gratuito a Gemini con límites muy generosos (1M tokens/día).

### ¿Puedo generar más de 20 partidos?

Sí, cambia `EVENTS_PER_WEEK` en `.env`:
```env
EVENTS_PER_WEEK=50
```

### ¿Los equipos son reales?

Sí, Gemini conoce equipos reales de todas las ligas principales (Manchester United, Barcelona, Bayern Munich, etc.).

### ¿Puedo agregar más ligas?

Sí, edita `src/types/leagues.ts` y agrega las ligas que quieras.

### ¿Funciona sin RabbitMQ?

Sí, el servicio funciona standalone y solo guarda fixtures en `./generated/`. RabbitMQ es opcional para integración con el resto del sistema.

### ¿Cómo pruebo sin esperar al lunes?

Usa el endpoint manual:
```bash
curl -X POST http://localhost:3004/generate \
  -H "Content-Type: application/json" \
  -d '{"eventsCount": 20}'
```

---

## 📄 Licencia

Proyecto académico - Universidad ORT Uruguay
Arquitectura de Software - 2025

---

## 👥 Equipo

Desarrollado como parte del sistema WLSB (Web Live Sports Betting).

**Componentes relacionados:**
- [LSO Adapter](../lso-adapter/README.md) - Validación y firma JWS
- [Core](../wlsb-core/README.md) - Lógica de negocio
- [Web API](../wlsb-web-api/web-api/README.md) - Gateway público

---

## 🆘 Soporte

**Logs en Docker:**
```bash
docker logs -f lso-generator
```

**Health Check:**
```bash
curl http://localhost:3004/health
curl http://localhost:3004/info
```

**Generar fixtures manualmente:**
```bash
curl -X POST http://localhost:3004/generate
```

**Ver fixtures generados:**
```bash
ls -lh generated/
cat generated/fixtures-*.json | jq
```

---

**Última actualización:** Sistema completo con simulación en vivo y RabbitMQ integration
