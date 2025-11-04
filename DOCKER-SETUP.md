# WLSB - Unified Docker Compose Setup

## Sprint Final - Arquitectura Completa

Este setup unifica todos los servicios del proyecto WLSB en un único Docker Compose.

## Arquitectura

```
Client
  ↓
Nginx (port 80) - Reverse Proxy
  ↓
  ├── Web API (port 3000) - Gateway, Auth, Cache
  │     ↓
  │     ├── Redis (cache & sessions)
  │     └── Core API (port 3001)
  │
  └── Core API (port 3001) - Business Logic
        ↓
        ├── MySQL (wlsb_core) - Transactional DB
        ├── MongoDB (wlsb_audit) - Audit Logs
        └── RabbitMQ - Message Broker
```

## Servicios

| Servicio | Puerto | Descripción |
|----------|--------|-------------|
| Nginx | 80 | Reverse proxy y load balancer |
| Web API | 3000 | Gateway, autenticación, cache |
| Core | 3001 | Lógica de negocio y dominio |
| MySQL | 3306 | Base de datos transaccional |
| MongoDB | 27017 | Logs de auditoría |
| RabbitMQ | 5672, 15672 | Message broker |
| Redis | 6379 | Cache y sesiones |

## Inicio Rápido

### 1. Construir e iniciar todos los servicios

```powershell
docker-compose up -d --build
```

### 2. Verificar el estado de los servicios

```powershell
docker-compose ps
```

### 3. Ver logs

```powershell
# Todos los servicios
docker-compose logs -f

# Servicio específico
docker-compose logs -f web-api
docker-compose logs -f core
docker-compose logs -f nginx
```

### 4. Ejecutar test de integración

```powershell
node test-e2e.js
```

### 5. Detener servicios

```powershell
docker-compose down
```

### 6. Limpiar todo (incluyendo volúmenes)

```powershell
docker-compose down -v
```

## Health Checks

Todos los servicios tienen health checks configurados:

- **Nginx**: `http://localhost/health`
- **Web API**: `http://localhost/api/health`
- **Core**: `http://localhost/core/health`
- **MySQL**: Comando interno `mysqladmin ping`
- **MongoDB**: Comando interno `mongosh ping`
- **RabbitMQ**: Comando interno `rabbitmq-diagnostics ping`
- **Redis**: Comando interno `redis-cli ping`

## Variables de Entorno

Todas las variables están centralizadas en `.env`:

```env
NODE_ENV=production
MYSQL_DATABASE=wlsb_core
MYSQL_USER=wlsb_user
MYSQL_PASSWORD=wlsb_secret
MONGO_DATABASE=wlsb_audit
RABBITMQ_USER=wlsb
RABBITMQ_PASSWORD=wlsb_rabbitmq_password
JWT_SECRET=your-super-secret-jwt-key-change-in-production
```

## Rutas Nginx

| Ruta | Backend | Descripción |
|------|---------|-------------|
| `/` | Web API | Raíz de la aplicación |
| `/api/*` | Web API | API pública |
| `/api/health` | Web API | Health check Web API |
| `/internal/*` | Core | Rutas internas Core |
| `/core/health` | Core | Health check Core |

## Comandos Útiles

### Rebuild de un servicio específico

```powershell
docker-compose up -d --build web-api
docker-compose up -d --build core
```

### Ver recursos utilizados

```powershell
docker stats
```

### Ejecutar comando en un contenedor

```powershell
docker-compose exec web-api sh
docker-compose exec core sh
docker-compose exec mysql mysql -u wlsb_user -p
```

### Reiniciar un servicio

```powershell
docker-compose restart web-api
docker-compose restart core
```

## Troubleshooting

### Servicios no inician

1. Verificar logs: `docker-compose logs [servicio]`
2. Verificar estado: `docker-compose ps`
3. Verificar health: `docker inspect [container-name] --format='{{.State.Health.Status}}'`

### Problemas de conectividad

1. Verificar que todos los servicios estén en la misma red: `docker network inspect wlsb-network`
2. Verificar health checks: todos deben estar "healthy"
3. Revisar configuración de puertos y variables de entorno

### Rebuild completo

```powershell
docker-compose down -v
docker-compose build --no-cache
docker-compose up -d
```

## Testing

### Test de infraestructura (Core)

```powershell
cd wlsb-core
npm run build
node test-infrastructure.js
```

### Test end-to-end (completo)

```powershell
node test-e2e.js
```

### Test de integración (Core)

```powershell
cd wlsb-core
npm test -- tests/integration/betAuditFlow.test.ts -i
```

## Desarrollo

Para desarrollo local sin Docker:

1. Iniciar solo las bases de datos:
```powershell
docker-compose up -d mysql mongodb rabbitmq redis
```

2. Iniciar servicios localmente:
```powershell
# Core
cd wlsb-core
npm run dev

# Web API
cd wlsb-web-api/web-api
npm run dev
```

## Producción

Para producción, cambiar:

1. Variables de entorno en `.env` (passwords, secrets)
2. NODE_ENV=production
3. Configurar SSL en Nginx
4. Habilitar réplicas de servicios (siguiente sprint)
5. Configurar rate limiting más estricto
6. Habilitar logs persistentes

## Sprint Completion

✅ Docker Compose unificado (Core + Web API + datastores)  
✅ Nginx básico (sin réplicas aún)  
✅ Health checks en todos los servicios  
✅ Variables de entorno centralizadas  
✅ Integration test: Cliente → Web API → Core → DB

## Próximo Sprint

- [ ] Réplicas de servicios con load balancing
- [ ] Circuit breakers y retry policies
- [ ] Métricas y monitoring (Prometheus + Grafana)
- [ ] Logs centralizados (ELK stack)
- [ ] SSL/TLS con certificados
- [ ] CI/CD pipeline
