# ADR 10: Nginx como Reverse Proxy

El sistema WLSB expone múltiples servicios HTTP: Web API (puerto 3000), Core (puerto 3001), Notification Service (puerto 3002), LSO Generator (puerto 3004), LSO Adapter (puerto 3003), y Payment Service (puerto 3005). Sin reverse proxy, los clientes necesitarían conocer múltiples puertos y gestionar conexiones directas a cada uno.

Los problemas sin reverse proxy son: múltiples puertos expuestos a internet, no hay single entry point, sin rate limiting centralizado, CORS debe configurarse en cada servicio, no se puede hacer load balancing fácilmente, y SSL/TLS debe configurarse en cada servicio. Los requisitos son: single entry point en puerto 80, routing (/api/* → Web API, /core/* → Core), load balancing preparado para múltiples réplicas, rate limiting de 5000 req/s por IP, compression gzip para responses grandes, security headers (X-Frame-Options, X-Content-Type-Options), y healthchecks de backends.

## Decisión

Nosotros usaremos Nginx Alpine como reverse proxy. Configuraremos upstreams para load balancing con algoritmo least_conn y keepalive connections (32 para web-api, 64 para core). Implementaremos rate limiting de 5000 req/s por IP con burst de 20 requests usando limit_req_zone. Configuraremos proxy settings con timeouts de 60s, headers apropiados (X-Real-IP, X-Forwarded-For, X-Forwarded-Proto, X-Request-ID), y buffering. Habilitaremos gzip compression para tipos de contenido comunes. Agregaremos security headers automáticos (X-Frame-Options, X-Content-Type-Options, X-XSS-Protection). El routing será /api/* → web-api-1:3000 y web-api-2:3000 (2 réplicas), /internal/* → core:3001 (2 réplicas con deploy.replicas), /health → nginx healthcheck, /core/health y /core/metrics → core monitoring.

## Justificación

Rechazamos PM2 como Process Manager porque no es un reverse proxy, solo gestiona procesos Node.js; no puede hacer routing HTTP como /api/* → Web API; no tiene rate limiting (requiere express-rate-limit); es single-machine y no distribuye carga entre containers Docker. PM2 sería útil para desarrollo local pero no para producción dockerizada.

Nginx ofrece single entry point (puerto 80 único para clientes, simplifica firewall rules), load balancing preparado (least_conn algoritmo ready, agregar réplicas es añadir línea en upstream), rate limiting centralizado (100 req/s por IP sin código en cada servicio), performance (10k+ concurrent connections, gzip reduce bandwidth), security (headers automáticos, backend services no expuestos directamente), y monitoring (/nginx_status muestra métricas, healthcheck integrado).

## Estado

Aceptado

## Consecuencias

*Positivas:*
- Single entry point: Puerto 80 único para clientes; simplifica firewall rules
- Load balancing preparado: least_conn algoritmo ready; agregar réplicas = añadir línea en upstream
- Rate limiting centralizado: 100 req/s por IP; no requiere código en cada servicio
- Performance: Nginx maneja 10k+ concurrent connections; gzip reduce bandwidth
- Security: Headers de seguridad automáticos; backend services no expuestos directamente
- Monitoring: /nginx_status muestra métricas; healthcheck integrado

*Negativas:*
- Single Point of Failure: Si Nginx cae, todo el sistema es inaccesible. Mitigado con restart policy + healthcheck en Docker Compose
- Latency adicional: Proxy agrega ~1-5ms por request. Aceptable porque overhead es mínimo
- Configuración adicional: Archivos nginx.conf y default.conf. Mitigado con documentación clara
- Debugging más complejo: Logs en Nginx + logs en backend. Mitigado con access logs que incluyen $request_id