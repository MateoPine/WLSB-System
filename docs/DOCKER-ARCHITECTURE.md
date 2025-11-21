# Arquitectura Docker - Plataforma WLSB
**Configuración Docker Lista para Producción**

## 📋 Descripción General

Este documento describe la arquitectura Docker para la plataforma WLSB (Web Lottery and Sports Betting), incluyendo orquestación de contenedores, gestión de recursos, networking y estrategias de despliegue.

## 🏗️ Componentes de la Arquitectura

### Topología de Servicios

```
┌─────────────────────────────────────────────────────────────────┐
│                      Internet/Usuarios                           │
└────────────────────────────┬────────────────────────────────────┘
                             │
                    ┌────────▼────────┐
                    │  Nginx (Port 80)│
                    │  Load Balancer  │
                    └────────┬────────┘
                             │
              ┌──────────────┴──────────────┐
              │                             │
      ┌───────▼────────┐          ┌────────▼───────┐
      │  Web API 1     │          │  Web API 2     │
      │  (Puerto 3000) │          │  (Puerto 3000) │
      └───────┬────────┘          └────────┬───────┘
              │                             │
              └──────────────┬──────────────┘
                             │
                ┌────────────▼──────────────┐
                │                           │
        ┌───────▼────────┐      ┌──────────▼─────────┐
        │ Servicio Core  │      │ Servicio Payment   │
        │  (2 réplicas)  │      │  (Puerto 3005)     │
        │  (Puerto 3001) │      └──────────┬─────────┘
        └───────┬────────┘                 │
                │                          │
    ┌───────────┴──────────────────────────┴───────────┐
    │                                                   │
┌───▼────┐  ┌──────▼──┐  ┌──────▼────┐  ┌──────▼─────┐
│ MySQL  │  │ MongoDB │  │  RabbitMQ │  │   Redis    │
│ :3306  │  │  :27017 │  │:5672/:15672│  │   :6379    │
└────────┘  └─────────┘  └───────────┘  └────────────┘
```

### Pipeline LSO (Live Sports Odds)

```
┌─────────────────┐     ┌──────────────┐     ┌─────────────┐
│ LSO Generator   │────▶│ LSO Adapter  │────▶│ LSO Worker  │
│  (Gemini AI)    │     │  (Firma JWS) │     │ (2 réplicas)│
│   Puerto 3004   │     │  Puerto 3003 │     │  (consume)  │
└─────────────────┘     └──────────────┘     └─────────────┘
         │                       │                    │
         └───────────────────────┴────────────────────┘
                            RabbitMQ
```

## 🐳 Especificaciones de Contenedores

### Datastores

| Servicio | Imagen | Límite CPU | Límite Memoria | Persistencia | Health Check |
|---------|-------|-----------|--------------|-------------|--------------|
| **MySQL** | mysql:8.0 | 1.0 | 1GB | volumen `mysql_data` | `mysqladmin ping` |
| **MongoDB** | mongo:4.4 | 1.0 | 1GB | volumen `mongodb_data` | `mongo --eval` |
| **RabbitMQ** | rabbitmq:3.12-management | 1.0 | 1GB | volumen `rabbitmq_data` | `rabbitmq-diagnostics ping` |
| **Redis** | redis:7-alpine | 0.5 | 512MB | volumen `redis_data` + AOF | `redis-cli ping` |

### Servicios de Aplicación

| Servicio | Réplicas | Límite CPU | Límite Memoria | Puerto(s) | Health Check |
|---------|----------|-----------|--------------|---------|--------------|
| **Core** | 2 (PM2) | 1.0 | 512MB | 3001 | endpoint `/health` |
| **Web API 1** | 1 | 1.0 | 512MB | 3000 | endpoint `/health` |
| **Web API 2** | 1 | 1.0 | 512MB | 3000 | endpoint `/health` |
| **Payment Service** | 1 | 0.5 | 256MB | 3005 | `/payment/health` |
| **Notification** | 1 | 0.5 | 256MB | 3002 | `/api/v1/health` |
| **LSO Generator** | 1 | 0.5 | 512MB | 3004 | `/health` |
| **LSO Adapter** | 1 | 0.5 | 512MB | 3003 | `/health` |
| **LSO Worker** | 2 (PM2) | 1.0 | 512MB | N/A | Sin HTTP (worker) |
| **Nginx** | 1 | 0.5 | 256MB | 80 | `/health` (proxy) |

**Recursos Totales:**
- **CPU**: ~11.5 cores (con reservas: ~6 cores)
- **Memoria**: ~9GB (con reservas: ~5GB)

## 🔒 Características de Seguridad

### Límites de Recursos

Todos los servicios tienen límites de recursos definidos para prevenir:
- Ataques de agotamiento de memoria
- Inanición de CPU
- Acaparamiento de recursos por contenedores mal comportados

```yaml
deploy:
  resources:
    limits:
      cpus: '1.0'
      memory: 512M
    reservations:
      cpus: '0.5'
      memory: 256M
```

### Políticas de Reinicio

Todos los servicios configurados con `restart: unless-stopped`:
- Recuperación automática de fallos
- Sobrevive a reinicios del sistema
- Control manual cuando sea necesario

### Health Checks

Cada servicio implementa health checks:
- **Intervalo**: 10-30s dependiendo del servicio
- **Timeout**: 3-10s
- **Reintentos**: 3-10 intentos
- **Período de inicio**: 10s-120s (permite inicialización)

### Gestión de Secretos

- Secretos almacenados en archivo `.env` (no committeado)
- `.env.example` provee template con placeholders
- Soporta Docker secrets (mejora futura)

## 💾 Persistencia de Datos

### Estrategia de Volúmenes

| Volumen | Propósito | Prioridad Backup | Tamaño Estimado |
|--------|---------|----------------|---------------|
| `mysql_data` | Datos transaccionales core | **CRÍTICO** | 10-50GB |
| `mongodb_data` | Logs de auditoría, eventos | **ALTO** | 5-20GB |
| `redis_data` | Cache + sesiones (AOF) | **MEDIO** | 1-5GB |
| `rabbitmq_data` | Estado de cola de mensajes | **MEDIO** | 500MB-2GB |
| `lso_generator_data` | Fixtures generados | **BAJO** | 100MB-1GB |
| `lso_adapter_output` | Mensajes LSO procesados | **BAJO** | 100MB-1GB |

### Redis AOF (Append Only File)

Redis configurado con `--appendonly yes` para persistencia:
- Cada operación de escritura se registra
- Los datos sobreviven a reinicios de contenedor
- Trade-off: Escrituras ligeramente más lentas por durabilidad

### Estrategia de Backup

**Backups diarios recomendados para:**
1. MySQL: `docker exec wlsb-mysql mysqldump ...`
2. MongoDB: `docker exec wlsb-mongodb mongodump ...`
3. Redis: Archivos AOF en volumen

## 🌐 Networking

### Arquitectura Actual (Red Única)

Todos los servicios se comunican vía red bridge `wlsb-network`:
- Los contenedores pueden resolverse entre sí por nombre de servicio
- Resolución DNS manejada por Docker
- Ejemplo: `http://mysql:3306`, `http://redis:6379`

### Futuro: Separación de Redes (Planificado)

```
Red Externa (Público):
  - nginx
  - web-api-1
  - web-api-2

Red Interna (Privado):
  - core
  - datastores (mysql, mongodb, redis, rabbitmq)
  - servicios lso
  - payment-service
  - notification-service
```

**Beneficios:**
- Seguridad mejorada (datastores no accesibles directamente)
- Límites de servicio claros
- Mejor aislamiento

## 🚀 Despliegue

### Iniciando Servicios

```powershell
# Iniciar todos los servicios
docker-compose up -d

# Iniciar servicio específico
docker-compose up -d mysql redis

# Ver logs
docker-compose logs -f web-api-1

# Verificar salud de servicios
docker ps --format "table {{.Names}}\t{{.Status}}"
```

### Escalando Servicios

```powershell
# Escalar servicio Core (si no usa réplicas internas PM2)
docker-compose up -d --scale core=3

# Escalar LSO Worker
docker-compose up -d --scale lso-worker=4
```

### Actualizando Servicios

```powershell
# Reconstruir servicio específico
docker-compose build web-api-1
docker-compose up -d --no-deps web-api-1

# Reconstruir todo
docker-compose build
docker-compose up -d
```

### Deteniendo Servicios

```powershell
# Detener todos los servicios
docker-compose down

# Detener pero mantener volúmenes
docker-compose down --volumes=false

# Detener y eliminar todo (incluyendo volúmenes - ¡PELIGRO!)
docker-compose down -v
```

## 📊 Monitoreo

### Estado de Health Checks

```powershell
# Verificar salud de todos los contenedores
docker ps --format "table {{.Names}}\t{{.Status}}"

# Ver health checks en tiempo real
docker events --filter event=health_status
```

### Uso de Recursos

```powershell
# Monitoreo de recursos en tiempo real
docker stats

# Verificar contenedor específico
docker stats wlsb-mysql wlsb-redis
```

### Logs

```powershell
# Seguir logs de todos los servicios
docker-compose logs -f

# Logs de servicio específico
docker logs -f wlsb-core --tail 100

# Buscar en logs
docker logs wlsb-nginx 2>&1 | Select-String "error"
```

## 🔧 Resolución de Problemas

### Problemas Comunes

**Contenedor no inicia:**
```powershell
# Verificar logs
docker logs wlsb-mysql

# Inspeccionar contenedor
docker inspect wlsb-mysql

# Verificar límites de recursos
docker stats wlsb-mysql
```

**Health check fallando:**
```powershell
# Health check manual
docker exec wlsb-mysql mysqladmin ping

# Verificar dependencias
docker-compose ps
```

**Sin memoria:**
```powershell
# Verificar uso de memoria
docker stats --no-stream

# Aumentar límite de memoria en docker-compose.yml
# O reducir número de réplicas
```

**Conflictos de puertos:**
```powershell
# Verificar qué está usando el puerto
netstat -ano | findstr :3306

# Cambiar mapeo de puerto en docker-compose.yml
```

### Procedimientos de Emergencia

**Resetear todo:**
```powershell
docker-compose down -v
docker system prune -a --volumes
docker-compose up -d
```

**Restaurar desde backup:**
```powershell
# Detener servicios
docker-compose stop mysql

# Restaurar volumen
docker run --rm -v mysql_data:/data -v $(pwd)/backup:/backup ubuntu tar xvf /backup/mysql_backup.tar -C /data

# Iniciar servicios
docker-compose start mysql
```

## 📈 Ajuste de Rendimiento

### MySQL

- **Conexiones**: Configurar `max_connections` en config de MySQL
- **Buffer pool**: Ajustar `innodb_buffer_pool_size`
- **Índices**: Asegurar indexación adecuada en columnas frecuentemente consultadas

### Redis

- **Maxmemory**: Configurar política `maxmemory` para eviction de cache
- **AOF**: Usar `appendfsync everysec` para balance entre durabilidad y rendimiento

### RabbitMQ

- **Prefetch count**: Configurar en consumers (actualmente 5 para LSO Worker)
- **Límites de cola**: Configurar longitud máxima para prevenir agotamiento de memoria

### Servicios de Aplicación

- **Modo cluster PM2**: Core y LSO Worker usan 2 instancias cada uno
- **Connection pooling**: Conexiones MySQL y MongoDB en pool
- **Caching**: Redis usado para sesiones y consultas frecuentes

## 🏁 Checklist de Producción

- [ ] Configurar contraseñas fuertes en `.env` (mínimo 16 caracteres)
- [ ] Generar nuevo secreto JWT: `openssl rand -base64 32`
- [ ] Configurar credenciales OAuth2 reales (Google)
- [ ] Configurar webhook de Slack para notificaciones
- [ ] Configurar estrategia de backup
- [ ] Configurar monitoreo (Prometheus + Grafana)
- [ ] Configurar agregación de logs (stack ELK)
- [ ] Habilitar HTTPS con certificados SSL válidos
- [ ] Configurar reglas de firewall
- [ ] Configurar pipeline CI/CD
- [ ] Documentar procedimientos de recuperación ante desastres
- [ ] Probar escenarios de failover
- [ ] Pruebas de carga del sistema
- [ ] Auditoría de seguridad

---