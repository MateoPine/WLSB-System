# ADR 12: Nginx + réplicas Docker en lugar de PM2 clustering

## Estado

Aceptado – 2025-11-19

## Contexto

Para el Sprint 16 se requería dotar al **Core Service** de **alta disponibilidad** con las siguientes características:

- 2 réplicas del Core funcionando simultáneamente.
- Load balancing interno.
- Failover automático ante caída de una réplica.
- Verificación mediante test de resiliencia (apagar una réplica y comprobar que el sistema sigue funcionando).

Inicialmente se evaluó utilizar **PM2 (cluster mode)** dentro de cada contenedor Docker, ejecutando múltiples workers Node.js por contenedor. Esto generaba una topología con doble capa de clustering (PM2 + Docker) y varios problemas prácticos (configuración, debugging, consumo de memoria, issues en Alpine).

## Problema

La solución basada en PM2 clustering dentro de contenedores presentaba:

- Errores de entorno (`pm2-runtime: not found`) en Alpine Linux.
- **Doble capa de clustering** (PM2 dentro de Docker) difícil de razonar y monitorear.
- Aumento de complejidad en configuración y logs (PM2 + aplicación).
- Overhead de memoria por el daemon de PM2.
- Falta de un **failover real a nivel de contenedor**: si el contenedor cae, caen todos sus workers.

Se necesitaba una alternativa más simple y más alineada con el modelo de orquestación de Docker.

## Decisión

Adoptar **Nginx como load balancer** + **réplicas Docker (1 proceso por contenedor)**, sin clustering PM2 dentro de los contenedores.

### Arquitectura resultante

- **Nginx** como único punto de entrada y balanceador:
  - Balanceo de carga sobre las réplicas de Core.
  - Failover automático con reintentos configurados.
- **Core Service**:
  - 2 contenedores (`core-1`, `core-2`), cada uno con **un solo proceso Node.js** escuchando en el puerto 3001.
  - Réplicas definidas vía `deploy.replicas` / `docker compose up --scale core=2`.
- **LSO Workers**:
  - 2 réplicas de `lso-worker` (1 proceso por contenedor).
  - RabbitMQ distribuye mensajes entre workers usando `prefetch` y requeue en caso de fallo.

Esquema simplificado:

```text
Cliente → Nginx (LB) → Core-1 (3001)
                         Core-2 (3001)

RabbitMQ → LSO Worker-1
          LSO Worker-2
