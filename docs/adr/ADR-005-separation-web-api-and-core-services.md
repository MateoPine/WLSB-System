# ADR 5: Arquitectura multi-servicio con separación de responsabilidades

El sistema WLSB necesita exponer una API pública hacia internet sin comprometer la lógica de negocio crítica. La capa pública debe encargarse de autenticación OAuth2 + JWT, rate limiting por IP, cache de respuestas frecuentes, validación de entrada y configuración de CORS y headers de seguridad. La capa de negocio concentra las reglas de dominio (apuestas, wallets, eventos), las transacciones ACID sobre MySQL, el patrón Outbox para publicación de eventos, los workers en background (audit, LSO, outbox publisher), las migraciones de base de datos y el almacenamiento de auditoría en MongoDB. Además, se requieren servicios especializados para pagos, notificaciones, generación de fixtures deportivos y procesamiento asíncrono de mensajes LSO.

Un único servicio monolítico expondría directamente la lógica de dominio a internet, dificultaría escalar componentes de forma independiente, acoplaría los despliegues y complicaría tanto el testing aislado como la asignación de responsabilidades dentro del equipo.

## Decisión

Separar la solución en múltiples servicios especializados, organizados en capas:

### Capa de entrada (reverse proxy)

- **Nginx**: punto de entrada único al sistema. Realiza balanceo de carga entre réplicas de Web API, terminación de conexiones, configuración de headers de seguridad y enrutamiento.

### Capa de gateway y seguridad

- **Web API (2 réplicas)**: Gateway / Security Layer. Se encarga de autenticación OAuth2 (Google + mock), generación y validación de JWT, rate limiting (5000 req/s por IP), cache en Redis de respuestas frecuentes, configuración de CORS y security headers, validación de entrada, Server-Sent Events (SSE) para actualizaciones en tiempo real y proxy HTTP hacia el Core.

### Capa de lógica de negocio

- **Core Service (2 réplicas con PM2)**: Business Logic Layer. Implementa la lógica de dominio de apuestas y wallets, transacciones ACID sobre MySQL (Sequelize), patrón Outbox, migraciones de base de datos, auditoría en MongoDB y publishers/consumers de RabbitMQ.

- **LSO Worker (2 réplicas)**: workers dedicados que consumen mensajes LSO, verifican JWS, implementan anti-replay con Redis, utilizan locks distribuidos y actualizan odds en la base de datos con procesamiento paralelo.

### Servicios especializados

- **Payment Service**: mock de pasarela de pagos externa. Maneja tokenización de tarjetas y procesamiento de cobros con validación de Luhn, exponiendo una API REST independiente que simula un proveedor real (ej.: Stripe, PayPal).

- **Notification Service**: consumidor de RabbitMQ dedicado a notificaciones. Publica eventos de rentabilidad y alertas críticas en canales de Slack, desacoplando la lógica de notificaciones del Core.

- **LSO Generator**: generador automático de fixtures deportivos utilizando Gemini AI. Crea eventos de forma programada (cron), actualiza odds periódicamente y publica mensajes en RabbitMQ.

- **LSO Adapter**: adaptador que firma mensajes LSO con JWS (RS256), implementa deduplicación con Redis, expone JWKS público y publica mensajes firmados a RabbitMQ.

- **LSO Adapter Worker**: worker que consume fixtures del Generator, los procesa y los envía al Adapter para firma y publicación.

## Justificación

Se evaluaron y descartaron las siguientes alternativas:

- **Monolito único (Web + Core + Workers en un solo servicio)**  
  No permite escalar componentes de forma independiente (autenticación, procesamiento LSO, notificaciones), obliga a redeploy completo ante cualquier cambio, expone todo el código directamente a internet, dificulta el testing aislado y genera un único punto de fallo para toda la funcionalidad.

- **Microservicios finos por subdominio (User, Bet, Wallet, Event, Odds, Payment, Notification, etc. separados)**  
  Introduce un overhead excesivo con 10+ servicios para un dominio todavía cohesivo, obliga a manejar transacciones distribuidas complejas (2PC/Saga) para operaciones que hoy se resuelven con una única base de datos, requiere múltiples pipelines CI/CD, añade latencia entre servicios y complica el debugging distribuido sin aportar beneficios claros para el contexto académico.

- **API Gateway externo (AWS API Gateway, Kong, etc.) con backend monolítico**  
  Genera vendor lock-in y posibles costos adicionales, obliga a adaptar autenticación/cache a las capacidades del gateway, complica el desarrollo local (requiere emular el gateway) y no resuelve la necesidad de separar workers especializados (LSO, notificaciones, pagos).

- **Event Sourcing completo con servicios por evento**  
  Requiere reescritura total del modelo de dominio, introduce complejidad conceptual importante (proyecciones, snapshots, eventual consistency), dificulta consultas complejas que hoy son sencillas en SQL y aumenta significativamente la curva de aprendizaje del equipo sin que exista un requisito fuerte de auditoría temporal completa.

La arquitectura multi-servicio con separación de responsabilidades ofrece un equilibrio razonable: mantiene la cohesión del Core (apuestas + wallets + eventos como un único bounded context), separa concerns ortogonales (pagos, notificaciones, generación de fixtures) que tienen ciclos de vida independientes, permite escalado selectivo (Web API horizontal, workers LSO según throughput), facilita el despliegue independiente de servicios especializados, introduce un reverse proxy (Nginx) para manejo del tráfico entrante y mantiene la complejidad operativa manejable para un equipo académico.

## Estado

Aceptado

## Consecuencias

**Positivas**

- **Separación clara de responsabilidades por capa**  
  - Nginx: routing, balanceo de carga, terminación SSL.  
  - Web API: seguridad, autenticación, caching, rate limiting, SSE.  
  - Core: lógica de negocio y persistencia transaccional.  
  - Payment Service: procesamiento de pagos aislado y fácilmente mockeable.  
  - Notification Service: notificaciones asíncronas sin bloquear el Core.  
  - LSO Generator/Adapter/Workers: pipeline completo de fixtures con firma criptográfica.

- **Escalabilidad selectiva y granular**  
  - Web API: 2 réplicas + Nginx para escalar req/s.  
  - Core: 2 réplicas con PM2 para procesamiento transaccional.  
  - LSO Workers: 2 réplicas × 2 workers PM2 para alto throughput de mensajes.  
  - Servicios especializados: escalado independiente según su propia carga.

- **Despliegues desacoplados**  
  - Cambios en autenticación/rate limiting → solo Web API.  
  - Nuevas reglas de negocio → solo Core.  
  - Integración con un proveedor real de pagos → solo Payment Service.  
  - Nuevos canales de notificación → solo Notification Service.  
  - Ajustes en fixtures/odds → solo LSO Generator/Adapter.

- **Seguridad por capas (defence in depth)**  
  - Nginx como único punto de entrada público.  
  - Web API valida JWT antes de reenviar al Core.  
  - Core y servicios especializados solo accesibles desde la red interna Docker o RabbitMQ.  

- **Testing y trabajo en equipo más simples**  
  - Cada servicio se puede testear de forma aislada, mockeando sus dependencias.  
  - Distintos desarrolladores pueden trabajar en Web API, Core y servicios especializados con menos conflictos y acoplamiento.

- **Resiliencia y tolerancia a fallos**  
  - Si Payment Service falla, el Core sigue procesando apuestas (fail gracefully).  
  - Si Notification Service cae, el flujo de negocio principal se mantiene.  
  - Workers LSO con reintentos y DLQ en RabbitMQ para mensajes problemáticos.

**Negativas**

- **Latencia de red agregada**  
  - Nginx → Web API → Core → servicios especializados introduce hops adicionales (hasta ~100 ms más frente a un monolito local). Se mitiga con cache en Web API, keep-alive y timeouts adecuados.

- **Mayor complejidad operacional**  
  - 9 servicios de aplicación + 4 datastores (MySQL, MongoDB, Redis, RabbitMQ).  
  - Logs distribuidos que requieren agregación y correlación por `X-Request-ID`.  
  - Múltiples health checks y pipelines de despliegue.

- **Overhead de comunicación entre servicios**  
  - Duplicación de DTOs/tipos entre Web API, Core y servicios especializados.  
  - Necesidad de circuit breakers y versionado de APIs internas para evitar fallas en cascada.

- **Coordinación en cambios transversales**  
  - Cambios en formato de JWT o eventos de RabbitMQ pueden impactar a varios servicios y requieren despliegues coordinados.

- **Curva de aprendizaje más alta**  
  - Nuevos integrantes deben entender la interacción entre varios servicios y tecnologías (Docker Compose, Nginx, RabbitMQ, Redis), lo que incrementa el esfuerzo de onboarding frente a un monolito simple.
