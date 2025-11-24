# ADR 19: Server-Sent Events para actualizaciones en tiempo real

El sistema WLSB necesita notificar a los clientes web sobre eventos en tiempo casi real: actualización de odds durante eventos deportivos, nuevas apuestas para el panel fiscal, resultados de eventos, notificación de apuestas ganadas/perdidas a usuarios y cambios de estado de eventos (PENDING → LIVE → FINISHED).

Sin un mecanismo de push, los clientes deben recurrir a polling (por ejemplo, cada 5 segundos), lo que implica: latencia perceptible (el usuario ve cambios con varios segundos de retraso), carga innecesaria en la Web API y el Core (1000 usuarios → ~200 requests/s incluso si no hay cambios), consumo de ancho de banda donde la mayoría de las respuestas son “no hay novedades” y una escalabilidad pobre, ya que la carga crece linealmente con la cantidad de usuarios, degradando la experiencia de usuario.

Los requisitos para el canal de tiempo real son: latencia menor a 1 segundo para actualizaciones críticas (odds, resultados), capacidad de soportar 1000+ conexiones simultáneas, uso eficiente de bandwidth (enviar solo cuando hay cambios), targeting selectivo por rol o `userId`, heartbeats para mantener la conexión viva, limpieza correcta de recursos al desconectar clientes y una integración limpia con RabbitMQ.

## Decisión

Utilizar **Server-Sent Events (SSE)** como protocolo de comunicación unidireccional servidor → cliente para actualizaciones en tiempo real.

Se implementa un SSE Service dentro de la Web API con:

- Un Client Manager en memoria que mantiene un mapa de conexiones activas, indexadas por `clientId` y enriquecidas con `userId` y `role`.
- Conexiones HTTP en modo streaming (respuesta nunca se cierra) que envían eventos SSE (`event:`, `data:`).
- Heartbeat cada 30 segundos (mensajes `:ping`) para mantener vivas las conexiones y detectar clientes caídos.
- Métodos de broadcast:
  - broadcast global (todos los clientes)
  - `broadcastToRole(role)` para paneles fiscales / usuarios específicos
  - `broadcastToUser(userId)` para notificaciones personalizadas

La Web API se integra con RabbitMQ consumiendo eventos del exchange `events.topic` (por ejemplo, routing keys `odds.updated` y `result.set`) a través de una cola dedicada (p. ej. `web.updates.queue`). Los mensajes recibidos se transforman en eventos SSE y se envían a los clientes conectados. En el frontend se usa la API nativa EventSource del navegador, que incluye reconexión automática.

## Justificación

Se evaluaron y descartaron las siguientes alternativas:

- **WebSockets**  
  Ofrecen comunicación bidireccional, que no es necesaria en este caso (el cliente ya envía acciones por HTTP normal, ej. `POST /bets`). Requieren un handshake de upgrade HTTP → WebSocket más complejo, pueden presentar problemas con proxies/firewalls corporativos, necesitan lógica de reconexión manual en el cliente y añaden complejidad extra de protocolo para un flujo que es mayoritariamente push servidor → cliente.

- **Polling / Long Polling**  
  El polling fijo (cada N segundos) genera un gran número de requests, incluso cuando no hay cambios. El long polling reduce algo la latencia pero sigue creando y cerrando conexiones constantemente, mantiene requests abiertos en el servidor y escala mal con miles de clientes simultáneos. En la práctica no aporta ventajas significativas frente a SSE para este caso de uso.

- **GraphQL Subscriptions**  
  Requieren WebSockets por debajo, con las mismas dificultades mencionadas, y añaden la complejidad de incorporar GraphQL en un sistema donde el resto de los endpoints son REST. Sería claramente overkill para el alcance actual.

SSE, en cambio:

- Proporciona **comunicación unidireccional eficiente**, exactamente alineada con la necesidad de enviar actualizaciones desde el servidor.
- Cuenta con **auto-reconnect** incorporado en la API EventSource.
- Utiliza un formato **text-based simple** (líneas `event:`/`data:`), fácil de loguear y depurar.
- Es un **estándar web** soportado por todos los navegadores modernos.
- Es más simple de implementar y operar que una infraestructura WebSocket completa para este escenario.

## Estado

Aceptado

## Consecuencias

**Positivas**

- **Baja latencia percibida**  
  Los cambios relevantes (odds, resultados, nuevas apuestas) se envían en cuanto llegan desde RabbitMQ, logrando latencias <1 segundo y una UX claramente mejor que el polling periódico.

- **Uso eficiente de bandwidth y CPU**  
  El servidor solo envía datos cuando hay cambios; los heartbeats son livianos y poco frecuentes. Se evita el patrón de “muchas requests vacías” del polling.

- **Mejor escalabilidad que el polling**  
  Con SSE, 1000 clientes equivalen a 1000 conexiones abiertas con tráfico solo cuando hay eventos, en lugar de cientos de requests por segundo constantes. Esto reduce significativamente la carga sobre la Web API y el Core.

- **Reconexión automática en el cliente**  
  `EventSource` implementa reconexión automática cuando se corta la conexión, sin necesidad de lógica custom en el frontend.

- **API estándar y sencilla**  
  No se introduce una nueva tecnología (GraphQL, librerías WebSocket específicas); se usa la API nativa del navegador, bien documentada y soportada.

- **Targeting selectivo**  
  El modelo de Client Manager permite enviar eventos a todos, a un rol particular (por ejemplo, fiscales) o a un usuario específico, sin tener que abrir canales separados por cada combinación.

- **Integración directa con RabbitMQ**  
  La Web API actúa como “bridge” entre RabbitMQ (`events.topic`) y SSE, desacoplando el Core de los clientes y manteniendo la lógica de tiempo real fuera del dominio de negocio.

**Negativas**

- **Unidireccionalidad**  
  SSE es solo servidor → cliente; las acciones del usuario siguen yendo por HTTP clásico. En este sistema es aceptable, ya que las operaciones de negocio ya están modeladas como requests REST.

- **Consumo de memoria por conexión**  
  Cada conexión SSE mantiene un objeto de respuesta abierto y entradas en el Client Manager; con 1000 clientes esto puede representar decenas de MB de memoria. Se mitiga con escalado horizontal de la Web API y, en el futuro, con Redis pub/sub para coordinar múltiples réplicas.

- **Limitaciones de HTTP/1.1**  
  Los navegadores limitan el número de conexiones simultáneas por dominio (típicamente 6). Varias pestañas abiertas podrían alcanzar ese límite. HTTP/2 y HTTP/3 alivian este problema al multiplexar streams sobre una sola conexión, pero requieren configuración extra en nginx.

- **Sin soporte nativo para binario**  
  SSE está orientado a texto; se envía JSON serializado. No es apto para video/audio u otros payloads binarios, aunque para este sistema solo se necesitan mensajes JSON ligeros.

- **Complejidad en entornos con balanceo de carga**  
  Con múltiples réplicas de Web API, es necesario gestionar sticky sessions o usar Redis/pub-sub para que todas las réplicas puedan emitir los mismos eventos a sus clientes locales. Esto añade complejidad de infraestructura.

En resumen, SSE equilibra bien simplicidad, rendimiento y experiencia de usuario para los requerimientos de tiempo real de WLSB, sin introducir la carga adicional de operar una infraestructura WebSocket completa ni la ineficiencia inherente al polling.
