# ADR-012: Nginx + Docker Replicas sobre PM2 Clustering

## Estado
**Aceptado** - 2025-11-19

## Contexto

Para el Sprint 16, se requería implementar alta disponibilidad para el servicio Core con las siguientes características:
- 2 réplicas del Core funcionando simultáneamente
- Load balancing interno
- Failover automático cuando una réplica falla
- Test de resiliencia: apagar 1 réplica → otra sigue procesando

### Problema

Inicialmente se consideró usar PM2 (Process Manager 2) para clustering dentro de cada contenedor Docker. Sin embargo, esto introdujo complejidad innecesaria:

```
Opción PM2:
┌─────────────────┐    ┌─────────────────┐
│  Container 1    │    │  Container 2    │
│ ┌─────────────┐ │    │ ┌─────────────┐ │
│ │ PM2 Cluster │ │    │ │ PM2 Cluster │ │
│ │  Worker 1   │ │    │ │  Worker 1   │ │
│ │  Worker 2   │ │    │ │  Worker 2   │ │
│ └─────────────┘ │    │ └─────────────┘ │
└─────────────────┘    └─────────────────┘
     4 procesos total = 2 containers × 2 PM2 workers
```

**Problemas encontrados con PM2**:
- `pm2-runtime: not found` - PATH issues en Alpine Linux
- Doble capa de clustering (PM2 + Docker) innecesaria
- Mayor complejidad de configuración y debugging
- Overhead de memoria por proceso PM2

### Requisitos

- **Alta disponibilidad**: Si un nodo falla, el sistema sigue funcionando
- **Simplicidad**: Configuración mantenible y debuggeable
- **Failover automático**: Sin intervención manual
- **Escalabilidad**: Fácil agregar/quitar réplicas

## Decisión

**Usar Nginx como load balancer + Docker Compose replicas (sin PM2)**

### Arquitectura Final

```
                    ┌─────────────┐
                    │    Nginx    │
                    │  (LB + HA)  │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼                         ▼
      ┌───────────────┐         ┌───────────────┐
      │   Core-1      │         │   Core-2      │
      │ (1 proceso)   │         │ (1 proceso)   │
      │ Puerto 3001   │         │ Puerto 3001   │
      └───────────────┘         └───────────────┘
              │                         │
              └────────────┬────────────┘
                           ▼
                    ┌─────────────┐
                    │  RabbitMQ   │
                    │ (distribuye │
                    │  mensajes)  │
                    └──────┬──────┘
              ┌────────────┼────────────┐
              ▼                         ▼
      ┌───────────────┐         ┌───────────────┐
      │ LSO Worker-1  │         │ LSO Worker-2  │
      │ (1 proceso)   │         │ (1 proceso)   │
      └───────────────┘         └───────────────┘

Total: 2 Core API + 2 LSO Workers = 4 procesos
```

### Configuración Implementada

#### 1. Docker Compose con Réplicas

```yaml
# docker-compose.yml
core:
  build:
    context: ./wlsb-core
    dockerfile: Dockerfile
  # Sin container_name para permitir réplicas
  restart: unless-stopped
  expose:
    - "3001"
  ports:
    - "3001-3002:3001"
  command: sh -c "npm run migrate && npm start"
  deploy:
    replicas: 2
    restart_policy:
      condition: on-failure
      delay: 5s
      max_attempts: 3
```

#### 2. Nginx con DNS Dinámico para Failover

```nginx
# nginx/conf.d/default.conf

# Docker DNS resolver
resolver 127.0.0.11 valid=10s ipv6=off;

location /core/health {
    # Variable fuerza re-resolución DNS en cada request
    set $core_backend "http://core:3001";
    proxy_pass $core_backend/health;

    # Failover automático
    proxy_connect_timeout 3s;
    proxy_next_upstream error timeout;
    proxy_next_upstream_tries 3;
}
```

**Clave del failover**: Usar `set $variable` en lugar de upstream estático fuerza a Nginx a re-resolver el DNS de Docker en cada request. Cuando una réplica falla, Docker DNS automáticamente la excluye y la siguiente request va a una réplica saludable.

#### 3. LSO Workers con RabbitMQ

```yaml
lso-worker:
  command: sh -c "npm run migrate && npm run worker"
  deploy:
    replicas: 2
```

RabbitMQ distribuye mensajes automáticamente entre los workers con `prefetch`:
- Cada worker tiene `prefetch=10`
- Round-robin con fair dispatch
- Si un worker muere, sus mensajes unacked vuelven a la cola

### Por qué 2 Réplicas del Core

| Factor | Justificación |
|--------|---------------|
| **Disponibilidad** | Con 2 réplicas, probabilidad de ambas fallando simultáneamente es muy baja |
| **Failover** | Tiempo de recuperación = 0 (la otra réplica ya está activa) |
| **Recursos** | 2 contenedores = overhead razonable vs beneficio de HA |
| **Testing** | Mínimo necesario para probar failover real |
| **Costo** | Balance entre redundancia y recursos |

**Cálculo de disponibilidad**:
- 1 réplica con 99% uptime = 99% disponibilidad
- 2 réplicas con 99% uptime cada una = 99.99% disponibilidad (1 - 0.01²)

## Alternativas Consideradas

### Alternativa 1: PM2 Clustering dentro de Docker

```javascript
// ecosystem.config.js
module.exports = {
  apps: [{
    name: 'wlsb-core-api',
    script: 'dist/app.js',
    instances: 2,
    exec_mode: 'cluster'
  }]
};
```

**Rechazada por**:
- ❌ **Complejidad innecesaria**: Dos capas de clustering (PM2 + Docker)
- ❌ **PATH issues**: `pm2-runtime: not found` en Alpine Linux
- ❌ **Sin failover real**: Si el contenedor muere, todos los workers PM2 mueren
- ❌ **Debugging difícil**: Logs de PM2 + logs de app mezclados
- ❌ **Overhead**: PM2 daemon consume memoria adicional

### Alternativa 2: Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
spec:
  replicas: 2
```

**Rechazada por**:
- ❌ **Overkill**: Complejidad excesiva para el proyecto actual
- ❌ **Curva de aprendizaje**: Requiere conocimiento de K8s
- ✅ **Considerado para futuro**: Si se necesita escalar a múltiples nodos

### Alternativa 3: Docker Swarm

```yaml
deploy:
  replicas: 2
  mode: replicated
```

**Parcialmente adoptada**:
- ✅ Sintaxis `deploy.replicas` compatible
- ❌ No se activó Swarm mode (innecesario para single-node)
- ✅ Funciona con `docker compose up --scale`

## Consecuencias

### Positivas

1. **Simplicidad**:
   - 1 proceso por contenedor
   - Logs claros sin mezcla de PM2
   - Dockerfile simple sin PM2

2. **Failover real**:
   - Si contenedor muere, otro sigue
   - Nginx detecta falla en <10s
   - Docker restart automático

3. **Escalabilidad horizontal**:
   - `docker compose up --scale core=3` añade réplica
   - Sin cambios en código

4. **Debugging más fácil**:
   - `docker logs core-1` muestra solo ese proceso
   - Sin capas intermedias

5. **Menos recursos**:
   - Sin PM2 daemon
   - Sin overhead de clustering interno

### Negativas

1. **Múltiples contenedores**:
   - Más contenedores que procesos PM2
   - **Mitigado**: Overhead de Docker mínimo

2. **Configuración Nginx más compleja**:
   - DNS dinámico con variables
   - **Mitigado**: Bien documentado

3. **Puertos múltiples**:
   - Cada réplica expone puerto diferente (3001, 3002)
   - **Mitigado**: Nginx abstrae esto

## Verificación

### Test de Resiliencia Ejecutado

```
============================================
  TEST DE RESILIENCIA - CORE REPLICAS
============================================

Replicas iniciales:     2
Requests antes:         10/10 OK
Requests con 1 replica: 20/20 OK  ← Sistema siguió funcionando
Replicas finales:       2

[PASSED] Test de resiliencia EXITOSO!
```

### Métricas Observadas

| Métrica | Valor |
|---------|-------|
| Tiempo de failover | < 3 segundos |
| Requests perdidos durante failover | 0 |
| Tiempo de recuperación de réplica | ~15 segundos |

## Comandos de Operación

```bash
# Levantar con réplicas
docker compose up --scale core=2 --scale lso-worker=2 -d

# Ver réplicas activas
docker ps --filter "name=core"

# Test manual de failover
docker stop obligatorio-315078-289379-283558-core-1
curl http://localhost:80/core/health  # Debe responder OK

# Restaurar réplica
docker start obligatorio-315078-289379-283558-core-1

# Ejecutar test completo
.\test-resilience.ps1
```

## Referencias

- [Docker Compose Deploy](https://docs.docker.com/compose/compose-file/deploy/)
- [Nginx Upstream Module](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)
- [RabbitMQ Consumer Prefetch](https://www.rabbitmq.com/consumer-prefetch.html)
- Código fuente:
  - `docker-compose.yml` (líneas 102-175, 439-493)
  - `nginx/conf.d/default.conf`
  - `test-resilience.ps1`

## Notas

- PM2 sigue siendo útil para desarrollo local sin Docker
- Si se necesita más de 2-3 réplicas, considerar Kubernetes
- El número de réplicas puede ajustarse según carga real observada
- Monitoreo recomendado: alertas cuando queda solo 1 réplica activa

---

**Última actualización**: 2025-11-19
**Autor**: Equipo WLSB
**Estado**: Aceptado
