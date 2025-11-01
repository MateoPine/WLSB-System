# 🎲 WLSB Core - Sistema de Apuestas Deportivas

Servicio de dominio y orquestación para el sistema de apuestas WLSB (Win or Lose, Same Battle). Implementa el patrón Outbox para garantizar consistencia eventual y Event Sourcing para auditoría completa.

## 📋 Tabla de Contenidos

- [Arquitectura](#-arquitectura)
- [Tecnologías](#-tecnologías)
- [Instalación](#-instalación)
- [Configuración](#%EF%B8%8F-configuración)
- [Uso](#-uso)
- [API Endpoints](#-api-endpoints)
- [Testing](#-testing)
- [Patrones de Diseño](#-patrones-de-diseño)

---

## 🏗️ Arquitectura

```
┌─────────────┐
│   Client    │
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────────────┐
│         WLSB Core Service               │
│  ┌───────────┐  ┌──────────────────┐   │
│  │   HTTP    │  │   Workers        │   │
│  │   API     │  │ • OutboxPublisher│   │
│  │           │  │ • AuditWorker    │   │
│  └───────────┘  └──────────────────┘   │
└─────────────────────────────────────────┘
       │                    │
       ▼                    ▼
┌──────────────┐    ┌──────────────┐
│    MySQL     │    │   RabbitMQ   │
│ (Transact.)  │    │  (Messages)  │
└──────────────┘    └───────┬──────┘
                            │
                            ▼
                    ┌──────────────┐
                    │   MongoDB    │
                    │  (Auditoría) │
                    └──────────────┘
```

### Bases de Datos

- **MySQL**: Datos transaccionales (usuarios, wallets, apuestas, eventos)
- **MongoDB**: Logs de auditoría (event sourcing)
- **RabbitMQ**: Cola de mensajes para desacoplamiento

---

## 🛠️ Tecnologías

- **Node.js 20+** - Runtime
- **Express** - Framework HTTP
- **Sequelize** - ORM para MySQL
- **MongoDB Driver** - Cliente nativo
- **amqplib** - Cliente RabbitMQ
- **Jest** - Testing framework
- **Docker & Docker Compose** - Containerización

---

## 🚀 Instalación

### Opción 1: Docker Compose (Recomendado)

```bash
# Clonar repositorio
git clone <repo-url>
cd wlsb-core

# Copiar variables de entorno
cp .env.example .env

# Levantar todos los servicios
docker-compose up -d

# Ver logs
docker-compose logs -f core

# Detener servicios
docker-compose down
```

### Opción 2: Instalación Local

#### Prerequisitos

- Node.js 20+
- MySQL 8.0
- MongoDB 7.0
- RabbitMQ 3.12

#### Pasos

```bash
# Instalar dependencias
npm install

# Configurar variables de entorno
cp .env.example .env
# Editar .env con tus credenciales

# Ejecutar migraciones
npm run migrate

# Cargar datos de prueba (opcional)
npm run seed

# Iniciar servidor
npm start

# O en modo desarrollo (con auto-reload)
npm run dev
```

---

## ⚙️ Configuración

### Variables de Entorno

Crear archivo `.env` basado en `.env.example`:

```env
# Application
NODE_ENV=development
PORT=3000

# MySQL
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=wlsb_user
MYSQL_PASSWORD=wlsb_secret
MYSQL_DATABASE=wlsb_core

# MongoDB
MONGO_URL=mongodb://localhost:27017/wlsb_audit

# RabbitMQ
RABBITMQ_URL=amqp://localhost:5672
```

### Base de Datos

```bash
# Crear base de datos en MySQL
mysql -u root -p
CREATE DATABASE wlsb_core;
CREATE USER 'wlsb_user'@'localhost' IDENTIFIED BY 'wlsb_secret';
GRANT ALL PRIVILEGES ON wlsb_core.* TO 'wlsb_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;

# Ejecutar migraciones
npm run migrate

# Cargar datos de prueba
npm run seed
```

---

## 💻 Uso

### Comandos Disponibles

```bash
npm start           # Iniciar en producción
npm run dev         # Iniciar con nodemon (desarrollo)
npm run migrate     # Ejecutar migraciones de BD
npm run seed        # Cargar datos de prueba
npm test            # Ejecutar tests con coverage
npm run test:watch  # Tests en modo watch
```

### Docker Commands

```bash
# Build y start
docker-compose up --build

# Solo start
docker-compose up -d

# Ver logs de un servicio específico
docker-compose logs -f core

# Ejecutar comando en contenedor
docker-compose exec core npm run migrate

# Detener y limpiar
docker-compose down -v  # -v elimina volúmenes
```

---

## 📡 API Endpoints

### Health Check

```http
GET /health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2025-10-29T...",
  "uptime": 123.456,
  "service": "wlsb-core",
  "dependencies": {
    "mysql": "ok",
    "mongodb": "ok"
  }
}
```

### Wallet

#### Consultar Balance

```http
GET /internal/wallet/:email
```

**Response:**
```json
{
  "success": true,
  "userId": "uuid",
  "email": "user@example.com",
  "balance": 1000.00,
  "updatedAt": "2025-10-29T..."
}
```

#### Cargar Dinero

```http
POST /internal/wallet/load
Content-Type: application/json

{
  "userId": "uuid",
  "amount": 100,
  "token": "payment_token"
}
```

### Events

#### Listar Eventos

```http
GET /internal/events
GET /internal/events?status=live
GET /internal/events?status=upcoming
```

**Response:**
```json
{
  "success": true,
  "count": 4,
  "events": [
    {
      "id": "uuid",
      "externalId": "evt_001",
      "homeTeam": "Nacional",
      "awayTeam": "Peñarol",
      "league": "Primera División",
      "status": "live",
      "startTime": "2025-10-29T...",
      "odds": {
        "home": 2.5,
        "draw": 3.2,
        "away": 2.8
      }
    }
  ]
}
```

### Bets

#### Colocar Apuesta

```http
POST /internal/bets
Content-Type: application/json

{
  "userId": "uuid",
  "eventId": "uuid",
  "option": "home",  // "home" | "draw" | "away"
  "amount": 50
}
```

**Response:**
```json
{
  "success": true,
  "bet": {
    "id": "uuid",
    "userId": "uuid",
    "eventId": "uuid",
    "option": "home",
    "amount": 50.00,
    "oddValue": 2.5,
    "potentialWin": 125.00,
    "status": "pending",
    "placedAt": "2025-10-29T..."
  }
}
```

---

## 🧪 Testing

### Ejecutar Tests

```bash
# Todos los tests
npm test

# Con coverage
npm test -- --coverage

# Modo watch
npm run test:watch

# Test específico
npm test -- tests/models/User.test.js
```

### Scripts de Testing PowerShell

```powershell
# Test de endpoints HTTP
.\test-api.ps1

# Test del patrón Outbox
.\test-outbox.ps1

# Test del flujo completo (E2E)
.\test-full-flow.ps1
```

### Coverage Actual

```
All files       | 75.8% | 50% | 63.15% | 76.05%
```

---

## 🎯 Patrones de Diseño

### Outbox Pattern

Garantiza que los eventos se publiquen a RabbitMQ de manera confiable:

1. **Transacción Atómica**: Apuesta + Evento en tabla `outbox`
2. **OutboxPublisher Worker**: Lee tabla cada 5s y publica a RabbitMQ
3. **Marca como publicado**: Evita duplicados

```javascript
// Dentro de una transacción
await sequelize.transaction(async (t) => {
  // 1. Crear apuesta
  const bet = await Bet.create({...}, { transaction: t });
  
  // 2. Crear evento en outbox
  await Outbox.create({
    aggregateId: bet.id,
    eventType: 'audit.bet.placed',
    payload: {...}
  }, { transaction: t });
});
```

### Event Sourcing (Auditoría)

Todos los eventos importantes se guardan en MongoDB para trazabilidad:

```javascript
// Estructura de evento en MongoDB
{
  aggregateId: "bet-uuid",
  eventType: "bet.placed",
  timestamp: ISODate("2025-10-29T..."),
  actor: { id: "user-uuid", role: "bettor" },
  payload: {
    betId: "...",
    eventId: "...",
    amount: 50,
    option: "home"
  },
  source: "core",
  routingKey: "audit.bet.placed"
}
```

### Repository Pattern

Abstracción de acceso a datos:

```javascript
// UserRepository.js
class UserRepository {
  async findById(userId) { ... }
  async findByEmail(email) { ... }
  async create(userData) { ... }
}
```

### Use Cases

Lógica de negocio encapsulada:

```javascript
// PlaceBetUseCase.js
class PlaceBetUseCase {
  async execute(userId, eventId, option, amount) {
    // Validaciones
    // Lógica de negocio
    // Transacciones
    // Retorno de resultado
  }
}
```

---

## 📁 Estructura del Proyecto

```
wlsb-core/
├── src/
│   ├── config/           # Configuraciones (DB, RabbitMQ, etc.)
│   ├── models/           # Modelos Sequelize
│   ├── repositories/     # Capa de acceso a datos
│   ├── use-cases/        # Lógica de negocio
│   ├── workers/          # Procesos background
│   ├── routes/           # Endpoints HTTP
│   ├── migrations/       # Migraciones de BD
│   ├── seeders/          # Datos de prueba
│   └── app.js            # Aplicación principal
├── tests/                # Tests
├── docker-compose.yml    # Orquestación Docker
├── Dockerfile            # Imagen del servicio
└── package.json
```

---

## 🔄 Flujo de Datos

### Colocar Apuesta (End-to-End)

```
1. Cliente → POST /internal/bets
2. PlaceBetUseCase → Validaciones + Transacción
3. MySQL → Apuesta guardada + Evento en outbox
4. OutboxPublisher (cada 5s) → Lee outbox
5. RabbitMQ → Evento publicado (audit.bet.placed)
6. AuditWorker → Consume de RabbitMQ
7. MongoDB → Evento guardado en audit_logs
```

---

## 🐛 Troubleshooting

### Error: ECONNREFUSED MySQL

```bash
# Verificar que MySQL está corriendo
docker-compose ps mysql

# Ver logs
docker-compose logs mysql

# Recrear contenedor
docker-compose up -d --force-recreate mysql
```

### RabbitMQ Management UI

Acceder a: http://localhost:15672
- User: `wlsb`
- Password: `wlsb_rabbitmq_password`

### MongoDB Shell

```bash
docker-compose exec mongodb mongosh wlsb_audit

# Ver colecciones
show collections

# Ver audit logs
db.audit_logs.find().pretty()
```

---

## 📝 Licencia

MIT

---

## 👥 Equipo

Desarrollado por el equipo WLSB

---

## 📞 Soporte

Para issues y preguntas, crear un issue en el repositorio.
