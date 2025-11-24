# ADR 18: Arquitectura de Seguridad Multi-Capa (Defense in Depth)

El sistema WLSB maneja datos críticos y financieros que requieren protección robusta: información de usuarios, balances de wallets, transacciones, operaciones financieras (apuestas, cargas de wallet, pagos), integración externa con eventos LSO firmados con JWS, y API pública expuesta a internet vulnerable a ataques.

El threat model incluye: SQL Injection (impacto alto), XSS (impacto medio), CSRF (impacto alto), Broken Authentication (impacto crítico), Broken Authorization (impacto alto), Replay Attacks (impacto alto), MITM (impacto alto), Brute Force (impacto medio), Clickjacking (impacto bajo), e Information Disclosure (impacto medio). Implementar seguridad en una sola capa es insuficiente ya que si solo validamos JWT no validamos sesión para logout efectivo, no validamos roles para RBAC, no prevenimos replay attacks, no protegemos headers HTTP, y no validamos CORS.

## Decisión

Nosotros implementaremos arquitectura de seguridad multi-capa con 7 niveles de protección siguiendo el principio de defense in depth. Layer 1 (Nginx): SSL/TLS termination (localhost sin HTTPS en dev), security headers, request filtering, rate limiting 5000r/s. Layer 2 (Helmet.js): X-Frame-Options SAMEORIGIN, X-Content-Type-Options nosniff, X-XSS-Protection, HSTS, CSP. Layer 3 (CORS): CORS habilitado (configuración básica permite todos los origins en dev). Layer 4 (JWT Authentication): Bearer token validation, signature verification HS256 con shared secret, expiration check, issuer validation 'wlsb-web-api'. Layer 5 (Session Validation): Session existence check en Redis, logout invalidation con deleteSession, sliding session renewal con renewSession. Layer 6 (RBAC Parcial): Roles definidos (bettor/fiscal/admin) en JWT payload, verificación inline en endpoints específicos (ej: /auth/fiscal/login), middleware genérico pendiente de implementación. Layer 7 (Input Validation & Anti-Replay): JWS RS256 signature para LSO messages, JTI uniqueness check con Redis, business logic validation en Core.

## Justificación

Rechazamos OAuth 2.0 con Provider Externo (Auth0, Okta) porque tiene costo adicional por MAU, genera dependencia externa y lock-in, tiene latencia adicional por redirect flows, y es overkill para sistema no multi-tenant.

Rechazamos Passport.js con Múltiples Strategies porque agrega complejidad sin beneficio claro, solo necesitamos JWT strategy, y más abstracciones significa más superficie de ataque.

Rechazamos Security Solo en Nginx porque es single point of failure, no es defense in depth, Nginx no puede validar JWT payloads, y no puede hacer RBAC basado en roles de MySQL.

La arquitectura multi-capa ofrece defense in depth donde si una capa falla otras compensan, cubre OWASP Top 10 con protección comprensiva, cada capa tiene responsabilidad específica, usa estándares de industria (Helmet, CORS, JWT), y permite auditabilidad con logs en cada capa.

## Estado

Aceptado

## Consecuencias

*Positivas:*
- Defense in Depth: Si una capa falla otras compensan, múltiples barreras para atacantes
- Comprehensive Protection: Cubre mayoría de OWASP Top 10 vulnerabilities
- Auditability: Logs en cada capa facilitan debugging y forensics
- Flexibility: Fácil agregar nuevas capas o modificar existentes
- Best Practices: Helmet, CORS, JWT son estándares de industria probados
- Logout efectivo: Sessions en Redis permiten revocación inmediata de tokens
- RBAC foundation: Roles definidos en JWT, permite implementar middleware de autorización cuando sea necesario

*Negativas:*
- Latencia acumulativa: ~15-20ms overhead total por las 7 capas. Aceptable para mayoría de endpoints y monitoreable
- Complejidad: 7 capas pueden ser confusas para nuevos desarrolladores. Mitigado con documentación clara y onboarding dedicado
- Maintenance: Actualizar secrets, rotar keys requiere coordinación. Mitigado con secrets management (Vault futuro) y automation
- Over-engineering: Para API interna simple puede ser overkill. Necesario para API pública con datos financieros