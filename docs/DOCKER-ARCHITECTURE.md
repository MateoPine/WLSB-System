# Docker Architecture - WLSB Platform
**Sprint 4 Day 18: Production-Ready Docker Configuration**

## 📋 Overview

This document describes the Docker architecture for the WLSB (Web Lottery and Sports Betting) platform, including container orchestration, resource management, networking, and deployment strategies.

## 🏗️ Architecture Components

### Services Topology

```
┌─────────────────────────────────────────────────────────────────┐
│                         Internet/Users                           │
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
      │  (Port 3000)   │          │  (Port 3000)   │
      └───────┬────────┘          └────────┬───────┘
              │                             │
              └──────────────┬──────────────┘
                             │
                ┌────────────▼──────────────┐
                │                           │
        ┌───────▼────────┐      ┌──────────▼─────────┐
        │  Core Service  │      │  Payment Service   │
        │  (2 replicas)  │      │  (Port 3005)       │
        │  (Port 3001)   │      └──────────┬─────────┘
        └───────┬────────┘                 │
                │                          │
    ┌───────────┴──────────────────────────┴───────────┐
    │                                                   │
┌───▼────┐  ┌──────▼──┐  ┌──────▼────┐  ┌──────▼─────┐
│ MySQL  │  │ MongoDB │  │  RabbitMQ │  │   Redis    │
│ :3306  │  │  :27017 │  │:5672/:15672│  │   :6379    │
└────────┘  └─────────┘  └───────────┘  └────────────┘
```

### LSO (Live Sports Odds) Pipeline

```
┌─────────────────┐     ┌──────────────┐     ┌─────────────┐
│ LSO Generator   │────▶│ LSO Adapter  │────▶│ LSO Worker  │
│  (Gemini AI)    │     │  (JWS Sign)  │     │ (2 replicas)│
│   Port 3004     │     │  Port 3003   │     │  (consume)  │
└─────────────────┘     └──────────────┘     └─────────────┘
         │                       │                    │
         └───────────────────────┴────────────────────┘
                            RabbitMQ
```

## 🐳 Container Specifications

### Datastores

| Service | Image | CPU Limit | Memory Limit | Persistence | Health Check |
|---------|-------|-----------|--------------|-------------|--------------|
| **MySQL** | mysql:8.0 | 1.0 | 1GB | `mysql_data` volume | `mysqladmin ping` |
| **MongoDB** | mongo:4.4 | 1.0 | 1GB | `mongodb_data` volume | `mongo --eval` |
| **RabbitMQ** | rabbitmq:3.12-management | 1.0 | 1GB | `rabbitmq_data` volume | `rabbitmq-diagnostics ping` |
| **Redis** | redis:7-alpine | 0.5 | 512MB | `redis_data` volume + AOF | `redis-cli ping` |

### Application Services

| Service | Replicas | CPU Limit | Memory Limit | Port(s) | Health Check |
|---------|----------|-----------|--------------|---------|--------------|
| **Core** | 2 (PM2) | 1.0 | 512MB | 3001 | `/health` endpoint |
| **Web API 1** | 1 | 1.0 | 512MB | 3000 | `/health` endpoint |
| **Web API 2** | 1 | 1.0 | 512MB | 3000 | `/health` endpoint |
| **Payment Service** | 1 | 0.5 | 256MB | 3005 | `/payment/health` |
| **Notification** | 1 | 0.5 | 256MB | 3002 | `/api/v1/health` |
| **LSO Generator** | 1 | 0.5 | 512MB | 3004 | `/health` |
| **LSO Adapter** | 1 | 0.5 | 512MB | 3003 | `/health` |
| **LSO Worker** | 2 (PM2) | 1.0 | 512MB | N/A | No HTTP (worker) |
| **Nginx** | 1 | 0.5 | 256MB | 80 | `/health` (proxy) |

**Total Resources:**
- **CPU**: ~11.5 cores (with reservations: ~6 cores)
- **Memory**: ~9GB (with reservations: ~5GB)

## 🔒 Security Features

### Resource Limits

All services have defined resource limits to prevent:
- Memory exhaustion attacks
- CPU starvation
- Resource hogging by misbehaving containers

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

### Restart Policies

All services configured with `restart: unless-stopped`:
- Automatic recovery from crashes
- Survives system reboots
- Manual control when needed

### Health Checks

Every service implements health checks:
- **Interval**: 10-30s depending on service
- **Timeout**: 3-10s
- **Retries**: 3-10 attempts
- **Start Period**: 10s-120s (allows initialization)

### Secret Management

- Secrets stored in `.env` file (not committed)
- `.env.example` provides template with placeholders
- Supports Docker secrets (future enhancement)

## 💾 Data Persistence

### Volumes Strategy

| Volume | Purpose | Backup Priority | Size Estimate |
|--------|---------|----------------|---------------|
| `mysql_data` | Core transactional data | **CRITICAL** | 10-50GB |
| `mongodb_data` | Audit logs, events | **HIGH** | 5-20GB |
| `redis_data` | Cache + sessions (AOF) | **MEDIUM** | 1-5GB |
| `rabbitmq_data` | Message queue state | **MEDIUM** | 500MB-2GB |
| `lso_generator_data` | Generated fixtures | **LOW** | 100MB-1GB |
| `lso_adapter_output` | Processed LSO messages | **LOW** | 100MB-1GB |

### Redis AOF (Append Only File)

Redis configured with `--appendonly yes` for persistence:
- Every write operation logged
- Data survives container restarts
- Trade-off: Slightly slower writes for durability

### Backup Strategy

**Daily backups recommended for:**
1. MySQL: `docker exec wlsb-mysql mysqldump ...`
2. MongoDB: `docker exec wlsb-mongodb mongodump ...`
3. Redis: AOF files in volume

## 🌐 Networking

### Current Architecture (Single Network)

All services communicate via `wlsb-network` bridge network:
- Containers can resolve each other by service name
- DNS resolution handled by Docker
- Example: `http://mysql:3306`, `http://redis:6379`

### Future: Network Separation (Planned)

```
External Network (Public-facing):
  - nginx
  - web-api-1
  - web-api-2

Internal Network (Private):
  - core
  - datastores (mysql, mongodb, redis, rabbitmq)
  - lso services
  - payment-service
  - notification-service
```

**Benefits:**
- Enhanced security (datastores not directly accessible)
- Clear service boundaries
- Better isolation

## 🚀 Deployment

### Starting Services

```powershell
# Start all services
docker-compose up -d

# Start specific service
docker-compose up -d mysql redis

# View logs
docker-compose logs -f web-api-1

# Check service health
docker ps --format "table {{.Names}}\t{{.Status}}"
```

### Scaling Services

```powershell
# Scale Core service (if not using PM2 internal replicas)
docker-compose up -d --scale core=3

# Scale LSO Worker
docker-compose up -d --scale lso-worker=4
```

### Updating Services

```powershell
# Rebuild specific service
docker-compose build web-api-1
docker-compose up -d --no-deps web-api-1

# Rebuild all
docker-compose build
docker-compose up -d
```

### Stopping Services

```powershell
# Stop all services
docker-compose down

# Stop but keep volumes
docker-compose down --volumes=false

# Stop and remove everything (including volumes - DANGER!)
docker-compose down -v
```

## 📊 Monitoring

### Health Check Status

```powershell
# Check all container health
docker ps --format "table {{.Names}}\t{{.Status}}"

# Watch health checks in real-time
docker events --filter event=health_status
```

### Resource Usage

```powershell
# Real-time resource monitoring
docker stats

# Check specific container
docker stats wlsb-mysql wlsb-redis
```

### Logs

```powershell
# Follow logs for all services
docker-compose logs -f

# Logs for specific service
docker logs -f wlsb-core --tail 100

# Search logs
docker logs wlsb-nginx 2>&1 | Select-String "error"
```

## 🔧 Troubleshooting

### Common Issues

**Container not starting:**
```powershell
# Check logs
docker logs wlsb-mysql

# Inspect container
docker inspect wlsb-mysql

# Check resource limits
docker stats wlsb-mysql
```

**Health check failing:**
```powershell
# Manual health check
docker exec wlsb-mysql mysqladmin ping

# Check dependencies
docker-compose ps
```

**Out of memory:**
```powershell
# Check memory usage
docker stats --no-stream

# Increase memory limit in docker-compose.yml
# Or reduce number of replicas
```

**Port conflicts:**
```powershell
# Check what's using port
netstat -ano | findstr :3306

# Change port mapping in docker-compose.yml
```

### Emergency Procedures

**Reset everything:**
```powershell
docker-compose down -v
docker system prune -a --volumes
docker-compose up -d
```

**Restore from backup:**
```powershell
# Stop services
docker-compose stop mysql

# Restore volume
docker run --rm -v mysql_data:/data -v $(pwd)/backup:/backup ubuntu tar xvf /backup/mysql_backup.tar -C /data

# Start services
docker-compose start mysql
```

## 📈 Performance Tuning

### MySQL

- **Connections**: Configure `max_connections` in MySQL config
- **Buffer pool**: Adjust `innodb_buffer_pool_size`
- **Indexes**: Ensure proper indexing on frequently queried columns

### Redis

- **Maxmemory**: Set `maxmemory` policy for cache eviction
- **AOF**: Use `appendfsync everysec` for balance between durability and performance

### RabbitMQ

- **Prefetch count**: Configure in consumers (currently 5 for LSO Worker)
- **Queue limits**: Set max length to prevent memory exhaustion

### Application Services

- **PM2 cluster mode**: Core and LSO Worker use 2 instances each
- **Connection pooling**: MySQL and MongoDB connections pooled
- **Caching**: Redis used for sessions and frequent queries

## 🏁 Production Checklist

- [ ] Set strong passwords in `.env` (min 16 characters)
- [ ] Generate new JWT secret: `openssl rand -base64 32`
- [ ] Configure real OAuth2 credentials (Google)
- [ ] Set up Slack webhook for notifications
- [ ] Configure backup strategy
- [ ] Set up monitoring (Prometheus + Grafana)
- [ ] Configure log aggregation (ELK stack)
- [ ] Enable HTTPS with valid SSL certificates
- [ ] Configure firewall rules
- [ ] Set up CI/CD pipeline
- [ ] Document disaster recovery procedures
- [ ] Test failover scenarios
- [ ] Load test the system
- [ ] Security audit

## 📚 Additional Resources

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)
- [Health Check Best Practices](https://docs.docker.com/engine/reference/builder/#healthcheck)
- [Docker Security](https://docs.docker.com/engine/security/)

---

**Last Updated**: Sprint 4 Day 18  
**Version**: 1.0  
**Maintained by**: WLSB DevOps Team
