# ADR-014: Sistema de Monitoring, Metrics y Structured Logging

## Estado
**Aceptado** - 2025-11-19

## Contexto

Con la implementación de réplicas (ADR-012) y performance tuning (ADR-013), el sistema necesita observabilidad para:
- Monitorear el estado de todos los componentes
- Detectar problemas antes de que afecten usuarios
- Correlacionar eventos a través de múltiples servicios
- Facilitar debugging en ambiente distribuido

### Problema

Sin un sistema de monitoring adecuado:
1. **Invisibilidad**: No hay forma de saber el estado de las colas, cache, conexiones
2. **Debugging difícil**: Logs sin correlación hacen imposible seguir una request
3. **Reacción tardía**: Problemas se detectan solo cuando usuarios reportan
4. **Métricas dispersas**: Cada componente tiene su propia forma de reportar estado

### Requisitos

- **Endpoint único**: `/metrics` con todas las métricas del sistema
- **Structured logs**: JSON con timestamp, level, correlationId
- **Correlation ID**: Propagar ID único a través de toda la request
- **Métricas en tiempo real**: Estado actual de RabbitMQ, Redis, MySQL

## Decisión

### 1. MetricsService - Recolección Centralizada

```typescript
// wlsb-core/src/services/MetricsService.ts
interface SystemMetrics {
  timestamp: string;
  uptime_seconds: number;
  node_env: string;
  rabbitmq: {
    connected: boolean;
    queues: QueueMetrics[];
  };
  redis: RedisMetrics;
  mysql: MySQLMetrics;
  workers: WorkerMetrics;
}
```

**Métricas recolectadas**:

#### RabbitMQ
- Estado de conexión
- Por cada cola relevante:
  - `messages_ready`: Mensajes esperando procesamiento
  - `messages_unacked`: Mensajes en proceso
  - `consumers`: Número de workers consumiendo

```typescript
const response = await axios.get(`${this.rabbitMQUrl}/queues`, {
  auth: { username, password },
  timeout: 5000
});
```

**Justificación**: Permite detectar:
- Colas acumulando mensajes (workers lentos o caídos)
- Falta de consumers (servicios no levantados)
- Mensajes unacked (workers colgados)

#### Redis
- `used_memory_human`: Consumo de memoria
- `connected_clients`: Conexiones activas
- `keys_count`: Número de keys almacenadas
- `hit_rate`: Porcentaje de cache hits

```typescript
const info = await redis.info();
const keyspaceHits = parseInt(info.match(/keyspace_hits:(\d+)/)?.[1] || '0');
const keyspaceMisses = parseInt(info.match(/keyspace_misses:(\d+)/)?.[1] || '0');
const hitRate = (keyspaceHits / (keyspaceHits + keyspaceMisses)) * 100;
```

**Justificación**: Permite detectar:
- Memory pressure (consumo alto)
- Cache ineficiente (hit rate bajo)
- Leaks (keys creciendo sin control)

#### MySQL
- Estado de conexión
- Pool size, available, waiting

```typescript
const pool = (sequelize as any).connectionManager.pool;
return {
  connected: true,
  pool_size: pool?.size || 0,
  pool_available: pool?.available || 0,
  pool_waiting: pool?.pending || 0
};
```

**Justificación**: Permite detectar:
- Connection starvation (waiting > 0 constantemente)
- Pool exhaustion (available = 0)
- Connection leaks (size creciendo)

### 2. Structured Logging con Correlation ID

```typescript
// wlsb-core/src/utils/logger.ts
import { AsyncLocalStorage } from 'async_hooks';

const asyncLocalStorage = new AsyncLocalStorage<{ correlationId: string }>();

class Logger {
  runWithCorrelationId<T>(correlationId: string, fn: () => T): T {
    return asyncLocalStorage.run({ correlationId }, fn);
  }

  private formatLog(level: LogLevel, message: string, data?: any): LogEntry {
    return {
      timestamp: new Date().toISOString(),
      level,
      message,
      correlationId: this.getCorrelationId(),
      service: this.service,
      ...(data && { data })
    };
  }
}
```

**Formato de log**:

Production (JSON):
```json
{
  "timestamp": "2025-11-19T10:30:00.000Z",
  "level": "info",
  "message": "GET /api/events 200",
  "correlationId": "req_1700387400000_abc123",
  "service": "wlsb-core",
  "data": { "durationMs": 45 }
}
```

Development (Human-readable):
```
2025-11-19T10:30:00.000Z [INFO] [req_1700387400000_abc123] GET /api/events 200 {"durationMs":45}
```

**Justificación de AsyncLocalStorage**:
- Propaga correlationId automáticamente a través de async calls
- No requiere pasar ID manualmente a cada función
- Patrón estándar en Node.js para request context

### 3. Middleware de Correlation ID

```typescript
// wlsb-core/src/app.ts
app.use((req: Request, res: Response, next: NextFunction) => {
  const correlationId = req.headers['x-request-id'] as string ||
                    req.headers['x-correlation-id'] as string ||
                    `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  req.requestId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);

  const startTime = Date.now();

  logger.runWithCorrelationId(correlationId, () => {
    logger.info(`${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
      query: req.query,
      userAgent: req.headers['user-agent']
    });
  });

  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.runWithCorrelationId(correlationId, () => {
      logger.info(`${req.method} ${req.path} ${res.statusCode}`, {
        statusCode: res.statusCode,
        durationMs: duration
      });
    });
  });

  next();
});
```

**Comportamiento**:
1. Acepta ID existente de headers (`x-request-id`, `x-correlation-id`)
2. Genera ID único si no existe
3. Devuelve ID en response header
4. Loguea request entry y response con duración

### 4. Endpoint /metrics

```typescript
// wlsb-core/src/routes/health.ts
router.get('/metrics', async (_req: Request, res: Response) => {
  try {
    const metrics = await MetricsService.collect();
    res.json(metrics);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to collect metrics',
      message: (error as Error).message
    });
  }
});
```

**Acceso via Nginx**:
```nginx
location /core/metrics {
    set $core_backend "http://core:3001";
    proxy_pass $core_backend/metrics;
    proxy_connect_timeout 5s;
    proxy_next_upstream error timeout;
}
```

## Ejemplo de Respuesta /metrics

```json
{
  "timestamp": "2025-11-19T10:30:00.000Z",
  "uptime_seconds": 3600,
  "node_env": "development",
  "rabbitmq": {
    "connected": true,
    "queues": [
      {
        "name": "lso.incoming.queue",
        "messages_ready": 0,
        "messages_unacked": 0,
        "consumers": 2
      },
      {
        "name": "notification.queue",
        "messages_ready": 5,
        "messages_unacked": 1,
        "consumers": 1
      }
    ]
  },
  "redis": {
    "connected": true,
    "used_memory_human": "1.10M",
    "connected_clients": 7,
    "keys_count": 42,
    "hit_rate": 85.5
  },
  "mysql": {
    "connected": true,
    "pool_size": 10,
    "pool_available": 8,
    "pool_waiting": 0
  },
  "workers": {
    "outbox_publisher": {
      "status": "running",
      "last_run": "2025-11-19T10:29:57.000Z"
    },
    "audit_worker": {
      "status": "running",
      "last_run": "2025-11-19T10:29:58.000Z"
    }
  }
}
```

## Alternativas Consideradas

### Alternativa 1: Prometheus + Grafana

**Rechazada para MVP**:
- Mayor complejidad de infraestructura
- Requiere configurar exporters, scraping, dashboards
- Overhead adicional

**Para futuro**: Cuando el sistema crezca, migrar a Prometheus:
```typescript
// Futuro: prometheus-client
const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests'
});
```

### Alternativa 2: ELK Stack para logs

**Rechazada para MVP**:
- Elasticsearch, Logstash, Kibana requieren recursos significativos
- JSON logs son suficientes para grep/jq analysis

**Para futuro**: Cuando volumen de logs justifique infraestructura dedicada.

### Alternativa 3: APM comercial (DataDog, New Relic)

**Rechazada**:
- Costo por host
- Dependencia de servicio externo
- Overkill para sistema actual

## Consecuencias

### Positivas

1. **Visibilidad completa**: Un endpoint muestra todo el sistema
2. **Debugging facilitado**: Correlation ID permite seguir requests
3. **Detección proactiva**: Métricas revelan problemas antes de fallas
4. **Logs parseables**: JSON permite análisis automatizado
5. **Bajo overhead**: Recolección solo cuando se solicita

### Negativas

1. **Polling manual**: Sin alertas automáticas
   - **Mitigación futura**: Integrar con alerting system
2. **Worker metrics limitados**: Solo status básico
   - **Mitigación**: Agregar métricas detalladas de procesamiento
3. **Sin histórico**: Métricas son snapshot actual
   - **Mitigación futura**: Time-series database

## Uso Recomendado

### Monitoreo Manual
```bash
# Ver todas las métricas
curl -s http://localhost:80/core/metrics | jq

# Ver solo colas RabbitMQ
curl -s http://localhost:80/core/metrics | jq '.rabbitmq.queues'

# Ver hit rate de Redis
curl -s http://localhost:80/core/metrics | jq '.redis.hit_rate'
```

### Debugging con Correlation ID
```bash
# Buscar logs de una request específica
grep "req_1700387400000_abc123" logs/*.log | jq

# En producción (JSON logs)
cat app.log | jq 'select(.correlationId == "req_1700387400000_abc123")'
```

### Health Check vs Metrics
- `/health`: Rápido, para load balancers y k8s probes
- `/metrics`: Detallado, para debugging y monitoring dashboards

## Métricas de Alerta Sugeridas

| Métrica | Umbral Warning | Umbral Critical |
|---------|---------------|-----------------|
| Queue messages_ready | > 100 | > 1000 |
| Queue consumers | < 2 | 0 |
| Redis hit_rate | < 70% | < 50% |
| Redis memory | > 100MB | > 500MB |
| MySQL pool_waiting | > 0 | > 5 |
| MySQL pool_available | < 2 | 0 |

## Referencias

- [Node.js AsyncLocalStorage](https://nodejs.org/api/async_context.html)
- [RabbitMQ Management HTTP API](https://www.rabbitmq.com/management.html)
- [Redis INFO command](https://redis.io/commands/info/)
- [Sequelize Connection Pool](https://sequelize.org/docs/v6/other-topics/connection-pool/)
- ADR-012: Nginx + Docker Replicas
- ADR-013: Performance Tuning
- Código fuente:
  - `wlsb-core/src/services/MetricsService.ts`
  - `wlsb-core/src/utils/logger.ts`
  - `wlsb-core/src/routes/health.ts`
  - `wlsb-core/src/app.ts`

---

**Última actualización**: 2025-11-19
**Autor**: Equipo WLSB
**Estado**: Aceptado
