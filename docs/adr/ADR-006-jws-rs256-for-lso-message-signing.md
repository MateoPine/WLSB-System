# ADR 6: JWS con RS256 para Firma de Mensajes LSO

El sistema LSO genera eventos deportivos con el LSO Generator (Gemini AI) que deben ser consumidos por el Core de WLSB a través del flujo LSO Generator → RabbitMQ → LSO Adapter → RabbitMQ → LSO Worker (Core). Los requisitos de seguridad son: autenticidad (Core debe verificar que el mensaje proviene realmente del LSO Adapter), integridad (detectar cualquier modificación del mensaje en tránsito), no-repudio (LSO Adapter no puede negar haber enviado un mensaje), y anti-replay (prevenir que atacantes reenvíen mensajes válidos).

Sin firma criptográfica, un atacante podría interceptar mensajes en RabbitMQ e inyectar eventos deportivos falsos con odds manipuladas para fraude, causando pérdida de confianza del usuario y pérdidas financieras. Las amenazas específicas incluyen man-in-the-middle (modificar eventos en RabbitMQ), replay attacks (reenviar eventos antiguos), spoofing (inyectar eventos falsos), y data tampering (alterar odds para beneficio del atacante).

## Decisión

Nosotros implementaremos JWS (JSON Web Signature) con RS256 (RSA + SHA-256). El LSO Adapter firmará cada payload con una private key RSA de 2048 bits, incluyendo un JTI (JWT ID) único y timestamp. El mensaje firmado se publicará a RabbitMQ. El LSO Worker en Core obtendrá la public key desde el endpoint JWKS del LSO Adapter (/.well-known/jwks.json), verificará la firma, realizará check anti-replay del JTI en Redis, y procesará el evento si todo es válido.

## Justificación

Rechazamos HMAC (HS256) con shared secret porque LSO Adapter y Core deben compartir la misma clave, el no-repudio es débil dado que ambos pueden generar firmas válidas, la rotación de claves es compleja requiriendo coordinar ambos servicios, y RS256 es recomendación de IETF RFC 7518.

Rechazamos API Keys sin firma porque no garantiza integridad permitiendo que atacante modifique payload, no previene replay attacks usando la misma API key para todos los mensajes, no es estándar requiriendo lógica custom de validación, y la rotación es manual requiriendo restart de servicios.

Rechazamos confiar solo en network security (sin firma) porque asume que RabbitMQ es inviolable (confianza ciega), un admin de RabbitMQ puede inyectar mensajes (insider threat), si RabbitMQ se compromete todo el sistema cae (network compromise), y auditoría requiere prueba criptográfica de origen (no compliance).

RS256 con JWS proporciona autenticidad criptográfica (solo LSO Adapter puede firmar), integridad garantizada (modificación invalida firma), no-repudio fuerte (útil para auditoría), es estándar de industria (RFC 7515, OWASP), y facilita rotación de claves (publicar en JWKS con nuevo kid).

## Estado

Aceptado

## Consecuencias

**Positivas:**
- Autenticidad criptográfica: Solo LSO Adapter puede firmar mensajes válidos (private key secreta); Core verifica con public key (no necesita secret)
- Integridad garantizada: Cualquier modificación del payload invalida la firma, detectado automáticamente en verificación
- No-repudio fuerte: LSO Adapter no puede negar haber enviado mensaje firmado; útil para auditoría y compliance
- Estándar de industria: JWS es RFC 7515 (IETF), RS256 recomendado por OWASP, compatible con OAuth2/OpenID Connect
- Rotación de claves simplificada: Generar nuevo par RSA, publicar en JWKS con nuevo kid, Core automáticamente usa nueva clave
- Anti-replay integrado: JTI (JWT ID) único por mensaje con Redis tracking que previene duplicados

**Negativas:**
- Performance overhead: Firma RSA ~5-10ms por mensaje, verificación ~3-5ms. Aceptable porque procesamiento LSO no requiere <100ms
- Complejidad de gestión de claves: Private key debe estar segura (volumen Docker con permisos restringidos), rotación requiere proceso manual. Mitigado con keys en lso-adapter/keys/ con .gitignore
- Tamaño del mensaje: JWS agrega ~200-300 bytes al payload. Aceptable porque eventos LSO ya son ~1-5 KB
- Dependencia de LSO Adapter: Si LSO Adapter está caído, Core no puede fetch JWKS. Mitigado porque createRemoteJWKSet cachea claves con cooldownDuration
