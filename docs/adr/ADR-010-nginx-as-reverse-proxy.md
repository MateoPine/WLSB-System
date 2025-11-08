# ADR-010: Nginx como Reverse Proxy

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema WLSB expone múltiples servicios HTTP:
- Web API (puerto 3000)
- Core (puerto 3001)
- Notification Service (puerto 3002)
- LSO Generator (puerto 3004)
- LSO Adapter (puerto 3003)

### Problema

Sin reverse proxy, los clientes necesitarían conocer múltiples puertos y gestionar conexiones directas:

```
Cliente → http://localhost:3000/api/bets
Cliente → http://localhost:3001/events
Cliente → http://localhost:3002/health
```

**Problemas**:
- ❌ Múltiples puertos expuestos a internet
- ❌ No hay single entry point
- ❌ Sin rate limiting centralizado
- ❌ CORS debe configurarse en cada servicio
- ❌ No se puede hacer load balancing fácilmente
- ❌ SSL/TLS debe configurarse en cada servicio

### Requisitos

- **Single entry point**: Puerto 80 para todo
- **Routing**: `/api/*` → Web API, `/core/*` → Core
- **Load balancing**: Preparado para múltiples réplicas
- **Rate limiting**: 100 req/s por IP
- **Compression**: Gzip para responses grandes
- **Security headers**: X-Frame-Options, X-Content-Type-Options
- **Healthchecks**: Monitoring de backends

## Decisión

**Usar Nginx Alpine como reverse proxy**

### Arquitectura

```
Internet (Port 80)
        ↓
┌────────────────────────────────────┐
│   NGINX (Container: wlsb-nginx)    │
│         Alpine Linux               │
├────────────────────────────────────┤
│  Location /api/*                   │
│    → proxy_pass web_api_backend    │
│                                    │
│  Location /core/*                  │
│    → proxy_pass core_backend       │
│                                    │
│  Location /health                  │
│    → return 200 "healthy"          │
└────────────────────────────────────┘
        │                │
        ▼                ▼
┌──────────────┐  ┌──────────────┐
│   Web API    │  │     Core     │
│  :3000       │  │   :3001      │
└──────────────┘  └──────────────┘
```

### Configuración Implementada

#### 1. Upstreams (Load Balancing)

```nginx
# nginx/conf.d/default.conf
upstream web_api_backend {
    least_conn;  # Load balancing algorithm
    server web-api:3000 max_fails=3 fail_timeout=30s;
    # Future: server web-api-2:3000;
    keepalive 32;
}

upstream core_backend {
    least_conn;
    server core:3001 max_fails=3 fail_timeout=30s;
    keepalive 32;
}
```

#### 2. Rate Limiting

```nginx
# nginx/conf.d/default.conf
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=100r/s;

server {
    location /api/ {
        limit_req zone=api_limit burst=20 nodelay;

        proxy_pass http://web_api_backend;
    }
}
```

**Configuración**:
- Rate: 100 requests/segundo por IP
- Burst: Permite hasta 20 requests extra en spike
- Zone: 10MB de memoria (suficiente para ~160k IPs)

#### 3. Proxy Configuration

```nginx
location /api/ {
    # Timeout settings
    proxy_connect_timeout 60s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;

    # Headers
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # Buffering
    proxy_buffering on;
    proxy_buffer_size 4k;
    proxy_buffers 8 4k;

    proxy_pass http://web_api_backend;
}
```

#### 4. Compression

```nginx
# nginx/nginx.conf
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_comp_level 6;
gzip_types
    text/plain
    text/css
    text/xml
    text/javascript
    application/json
    application/javascript
    application/xml+rss
    application/atom+xml
    image/svg+xml;
```

#### 5. Security Headers

```nginx
# nginx/nginx.conf
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-XSS-Protection "1; mode=block" always;
```

### Routing Table

| Path | Upstream | Descripción |
|------|----------|-------------|
| `/api/*` | web-api:3000 | Gateway público |
| `/core/*` | core:3001 | Business logic (interno) |
| `/health` | nginx | Healthcheck de nginx |
| `/nginx_status` | nginx | Métricas internas |

## Alternativas Consideradas

### Alternativa 1: PM2 como Process Manager

```javascript
// ecosystem.config.js
module.exports = {
  apps: [
    { name: 'web-api', script: './wlsb-web-api/dist/index.js', instances: 4 },
    { name: 'core', script: './wlsb-core/dist/index.js', instances: 2 }
  ]
};
```

**Rechazada por**:
- ❌ **No es reverse proxy**: PM2 solo gestiona procesos Node.js
- ❌ **Sin routing HTTP**: No puede hacer `/api/*` → Web API
- ❌ **Sin rate limiting**: Requiere librería adicional (express-rate-limit)
- ❌ **Single-machine**: PM2 no distribuye carga entre containers Docker
- ✅ **Ventaja**: Útil para desarrollo local (no para producción dockerizada)

**Nota**: PM2 es un process manager, no un proxy. Sirve para ejecutar múltiples instancias de una app Node.js en una sola máquina, pero no resuelve el problema de routing HTTP entre servicios.

## Consecuencias

### Positivas ✅

1. **Single entry point**:
   - Puerto 80 único para clientes
   - Simplifica firewall rules

2. **Load balancing preparado**:
   - `least_conn` algoritmo ready
   - Agregar réplicas = añadir línea en upstream

3. **Rate limiting centralizado**:
   - 100 req/s por IP
   - No requiere código en cada servicio

4. **Performance**:
   - Nginx maneja 10k+ concurrent connections
   - Gzip reduce bandwidth

5. **Security**:
   - Headers de seguridad automáticos
   - Backend services no expuestos directamente

6. **Monitoring**:
   - `/nginx_status` muestra métricas
   - Healthcheck integrado

### Negativas ❌

1. **Single Point of Failure**:
   - Si Nginx cae, todo el sistema es inaccesible
   - **Mitigado**: Restart policy + healthcheck

2. **Latency adicional**:
   - Proxy add ~1-5ms por request
   - **Aceptable**: Overhead mínimo

3. **Configuración adicional**:
   - Archivos nginx.conf y default.conf
   - **Mitigado**: Bien documentado

4. **Debugging más complejo**:
   - Logs en Nginx + logs en backend
   - **Mitigado**: Access logs con $request_id

## Docker Compose Configuration

```yaml
# docker-compose.yml
nginx:
  image: nginx:alpine
  container_name: wlsb-nginx
  restart: unless-stopped
  ports:
    - "80:80"
  volumes:
    - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
    - ./nginx/conf.d:/etc/nginx/conf.d:ro
  depends_on:
    web-api:
      condition: service_healthy
    core:
      condition: service_healthy
  healthcheck:
    test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost:80/health"]
    interval: 10s
    timeout: 3s
    retries: 3
  networks:
    - wlsb-network
```

## Load Balancing (Future)

```nginx
# Configuración para múltiples réplicas
upstream web_api_backend {
    least_conn;
    server web-api-1:3000 weight=1;
    server web-api-2:3000 weight=1;
    server web-api-3:3000 weight=1;
    keepalive 32;
}

# Docker Compose para réplicas
docker-compose up --scale web-api=3
```

## Monitoring

### Access Logs
```nginx
log_format main '$remote_addr - $remote_user [$time_local] "$request" '
                '$status $body_bytes_sent "$http_referer" '
                '"$http_user_agent" "$http_x_forwarded_for" '
                'rt=$request_time';

access_log /var/log/nginx/access.log main;
```

### Metrics Endpoint
```nginx
location /nginx_status {
    stub_status on;
    access_log off;
    allow 127.0.0.1;  # Solo localhost
    deny all;
}
```

**Output**:
```
Active connections: 42
server accepts handled requests
 1000 1000 5000
Reading: 0 Writing: 1 Waiting: 41
```

## Referencias

- [Nginx Documentation](https://nginx.org/en/docs/)
- [Nginx as Reverse Proxy](https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/)
- [Nginx Rate Limiting](https://www.nginx.com/blog/rate-limiting-nginx/)
- [Nginx Upstreams](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)
- Código fuente:
  - `nginx/nginx.conf`
  - `nginx/conf.d/default.conf`

## Notas

- Nginx Alpine es imagen ligera (~25MB vs ~140MB de nginx:latest)
- SSL/TLS se configurará en futuras iteraciones (Certbot + Let's Encrypt)
- Rate limiting protege contra DoS básicos, no DDoS distribuidos
- Keepalive connections reduce latency en requests consecutivos

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
