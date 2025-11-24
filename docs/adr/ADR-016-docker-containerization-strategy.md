# ADR 16: Estrategia de Containerización con Docker Compose

El sistema WLSB está compuesto por 11 componentes diferentes que deben ejecutarse simultáneamente: servicios de aplicación (wlsb-core, wlsb-web-api, lso-adapter, lso-generator, payment-service, notification-service) e infraestructura (MySQL, MongoDB, Redis, RabbitMQ, Nginx).

El desarrollo y deployment de un sistema con tantos componentes presenta varios desafíos: configuración compleja donde cada desarrollador debe instalar y configurar 11 servicios manualmente, dependencias entre servicios donde wlsb-core no puede iniciar sin MySQL/Redis/RabbitMQ, inconsistencia entre entornos con "funciona en mi máquina" debido a diferencias en versiones, orden de inicio donde algunos servicios deben esperar a que otros estén listos, gestión de puertos con conflictos entre servicios, persistencia de datos que se pierden al reiniciar contenedores, y networking para comunicación entre servicios.

## Decisión

Nosotros usaremos Docker Compose como herramienta de orquestación para desarrollo local y testing, con health checks avanzados y gestión de dependencias. Implementaremos arquitectura en capas: Layer 1 (Infrastructure sin dependencias: mysql, redis, mongodb, rabbitmq), Layer 2 (Core services dependiendo de infrastructure), Layer 3 (API Gateway dependiendo de core), Layer 4 (Nginx reverse proxy dependiendo de APIs). Usaremos health checks con interval, timeout, retries y start_period para garantizar orden de inicio correcto, named volumes para persistencia de datos, bridge network para comunicación entre servicios, restart policy unless-stopped para recuperación automática, y environment variables desde archivo .env.

## Justificación

Rechazamos Kubernetes porque presenta complejidad excesiva para desarrollo local requiriendo cluster (Minikube, K3s), es overkill para escala actual sin necesidad de auto-scaling horizontal, y la configuración es mucho más verbosa con Deployments, Services, Ingress, ConfigMaps y Secrets.

Rechazamos Scripts Bash de inicio manual porque no hay gestión de dependencias ni espera a que MySQL esté listo causando race conditions, no hay health checks para detección de fallos, no hay networking integrado, y son difíciles de mantener.

Rechazamos Docker Swarm porque está menos adoptado que Kubernetes con comunidad más pequeña, presenta complejidad similar sin ofrecer ventajas significativas, y no es apto para desarrollo local.

Docker Compose ofrece sintaxis simple y declarativa, gestión automática de dependencias con health checks usando condition: service_healthy, named volumes para persistencia, DNS automático para comunicación entre servicios, es ideal para desarrollo local, y facilita migración a K8s si se necesita.

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Developer Experience optimizado: docker-compose up inicia todo el sistema, onboarding de nuevos desarrolladores en 10-15 minutos vs 2-4 horas, funciona igual en todas las máquinas
- Gestión automática de dependencias: Health checks garantizan orden de inicio correcto, no más "connection refused" por race conditions, reinicio automático en fallos
- Persistencia de datos: Volúmenes named persisten datos entre reinicios, init scripts automatizan setup de MySQL, no se pierden datos en desarrollo
- Networking simplificado: DNS automático (mysql, redis, mongodb), aislamiento de red, no hay conflictos de puertos
- Testing de integración facilitado: E2E tests pueden iniciar stack completo, teardown limpio con docker-compose down -v
- Documentación viva: docker-compose.yml documenta toda la arquitectura con versiones explícitas

**Negativas:**
- Overhead de recursos locales: 11 contenedores consumen ~4-6GB RAM, CPU intensivo en desarrollo. Mitigado documentando requisitos mínimos (8GB RAM, 4 cores)
- Build times lentos: Primera build puede tomar 5-10 minutos. Mitigado usando multi-stage builds y layer caching
- Complejidad de debugging: Logs distribuidos entre 11 servicios. Mitigado con docker-compose logs -f con grep y VSCode attach
- No apto para producción directamente: No tiene auto-scaling ni health monitoring avanzado. Requiere migración a K8s/ECS para producción
- Gestión de secretos limitada: Secretos en .env file no encriptados. Mitigado con Docker Secrets o HashiCorp Vault para futuro
