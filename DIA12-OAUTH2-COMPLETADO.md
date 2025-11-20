# ✅ DÍA 12 - OAUTH2 GOOGLE INTEGRATION - COMPLETADO

**Fecha**: 20 de noviembre de 2025  
**Sprint**: Sprint 3 - Dev 2  
**Objetivo**: Implementar autenticación OAuth2 con Google para usuarios bettor

---

## 📋 RESUMEN EJECUTIVO

Se implementó exitosamente la autenticación OAuth2 con Google usando Passport.js, permitiendo que usuarios apostadores (bettor) se autentiquen usando sus cuentas de Google. El sistema incluye:

- ✅ Integración completa con Google OAuth2
- ✅ Generación de JWT para sesiones
- ✅ Comunicación segura Web API ↔ Core mediante JWS (JSON Web Signature)
- ✅ Almacenamiento de sesiones en Redis
- ✅ Creación automática de usuarios y wallets
- ✅ Anti-replay protection con JTI (JWT ID)

---

## 🎯 FUNCIONALIDAD IMPLEMENTADA

### 1. **Flujo OAuth2 Completo**

```
Usuario → Google Login → Autorización → Callback → 
Web API (genera JWS) → Core (verifica JWS + crea usuario) → 
Web API (genera JWT) → Usuario autenticado
```

### **2. Endpoints Nuevos**

#### `GET /auth/google/login`
- Redirige al usuario a Google para autenticación
- Solicita permisos de `profile` y `email`

#### `GET /auth/external/callback`
- Procesa el callback de Google OAuth2
- Extrae información del usuario (googleId, email, name)
- Envía petición firmada con JWS a Core
- Genera JWT token de sesión
- Retorna token al usuario

#### `GET /wallet` (NUEVO)
- Obtiene el wallet del usuario autenticado sin necesidad de pasar email
- Usa el JWT token para identificar al usuario
- Retorna balance y walletId

**Respuesta exitosa de OAuth:**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "userId": "388e9048-2c3c-442a-9b99-b5808e0f95d5",
    "email": "r.donagrandi.segredo@gmail.com",
    "role": "bettor"
  },
  "expiresIn": "24h"
}
```

---

## 🔧 COMPONENTES MODIFICADOS

### **1. wlsb-web-api/web-api/src/config/oauth.ts** (NUEVO)
- Configuración de Passport.js con GoogleStrategy
- Validación de variables de entorno OAuth
- Extracción de perfil de usuario de Google

```typescript
export interface GoogleUserInfo {
  googleId: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  photo?: string;
}
```

### **2. wlsb-web-api/web-api/src/routes/auth.ts**
- Endpoints OAuth2: `/auth/google/login` y `/auth/external/callback`
- Integración con Passport para autenticación
- Llamada a Core con JWS para crear/buscar usuario
- Generación de JWT y sesión Redis

### **3. wlsb-web-api/web-api/src/server.ts**
- Inicialización de Passport: `app.use(passport.initialize())`
- Configuración de OAuth2 al startup
- RabbitMQ opcional para desarrollo

### **4. wlsb-web-api/web-api/src/middlewares/authenticate.ts**
- Fix de tipos TypeScript para compatibilidad con Passport
- `interface User extends JWTPayload` en lugar de `Request.user`

---

## 🔐 SEGURIDAD IMPLEMENTADA

### **JWS (JSON Web Signature) para comunicación inter-servicios**

1. **Web API firma requests a Core:**
   - Algoritmo: RS256 (RSA + SHA256)
   - Clave privada: `/app/keys/private.key`
   - Kid: `web-api-key-001`
   - Claims: `userId`, `email`, `role`, `jti` (anti-replay)

2. **Core verifica JWS:**
   - Obtiene JWKS público de Web API: `http://web-api:3000/.well-known/jwks.json`
   - Valida firma RSA
   - Verifica expiración (5 minutos)
   - Anti-replay check: almacena JTI en Redis (TTL 10 min)

### **JWT para sesiones de usuario**

- Algoritmo: HS256 (HMAC SHA256)
- Secret: Variable de entorno `JWT_SECRET`
- Expiración: 24 horas
- Claims: `userId`, `email`, `role`, `iss: wlsb-web-api`

---

## 🐳 CONFIGURACIÓN DOCKER

### **Variables de entorno agregadas:**

```env
# Google OAuth2
GOOGLE_CLIENT_ID=414449536056-8n6ka9f3cmgnv2eum1to8hgg7v73501i.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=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
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/external/callback
```

### **Docker Network Configuration:**

El contenedor Web API necesita un **alias DNS** para que Core pueda alcanzarlo:

```bash
docker network disconnect wlsb-network wlsb-web-api-oauth
docker network connect wlsb-network wlsb-web-api-oauth --alias web-api
```

Esto permite que Core resuelva `web-api:3000` correctamente para obtener el JWKS.

---

## 📦 DEPENDENCIAS NUEVAS

```json
{
  "dependencies": {
    "passport": "^0.7.0",
    "passport-google-oauth20": "^2.0.0"
  },
  "devDependencies": {
    "@types/passport": "^1.0.16",
    "@types/passport-google-oauth20": "^2.0.16"
  }
}
```

---

## 🧪 PRUEBAS REALIZADAS

### **Test Automatizado: test-oauth-complete.ps1**

```
✅ Test 1: Verificar información del usuario (GET /auth/me)
   - User ID: 388e9048-2c3c-442a-9b99-b5808e0f95d5
   - Email: r.donagrandi.segredo@gmail.com
   - Role: bettor

✅ Test 2: Verificar wallet del usuario bettor
   - Wallet ID: 388e9048-2c3c-442a-9b99-b5808e0f95d5
   - Balance: $0

✅ Test 3: Consultar eventos disponibles para apuestas
   - Usuario OAuth puede acceder a endpoints protegidos

✅ Test 4: Validar token JWT no expirado
   - Token válido, expira en 23.77 horas
   - Issued by: wlsb-web-api

✅ Test 5: Verificar sesión activa en Redis
   - Sesión encontrada: session:388e9048-2c3c-442a-9b99-b5808e0f95d5
```

**Resultado: 5/5 tests pasados ✅ - 100% EXITOSO**

---

## 🔍 PROBLEMAS ENCONTRADOS Y SOLUCIONES

### **Problema 1: Timeout en comunicación Web API → Core**
**Síntoma:** `Error: timeout of 5000ms exceeded`  
**Causa raíz:** Core intentaba obtener JWKS de `http://web-api:3000/.well-known/jwks.json` pero el contenedor se llamaba `wlsb-web-api-oauth`.  
**Solución:** Agregar alias DNS `web-api` al contenedor en la red Docker.

```bash
docker network connect wlsb-network wlsb-web-api-oauth --alias web-api
```

### **Problema 2: Conflicto de tipos TypeScript con Passport**
**Síntoma:** `Property 'user' must be of type 'User | undefined'`  
**Causa raíz:** Passport define `Request.user` como `User`, conflicto con nuestra interfaz `JWTPayload`.  
**Solución:** Cambiar declaración de tipos:

```typescript
// Antes (incorrecto)
interface Request {
  user?: JWTPayload;
}

// Después (correcto)
interface User extends JWTPayload {}
```

### **Problema 3: RabbitMQ bloqueaba startup en desarrollo**
**Síntoma:** Server no iniciaba si RabbitMQ no estaba disponible.  
**Solución:** Wrap de conexión RabbitMQ en try-catch para permitir modo degradado.

```typescript
try {
  await rabbitMQService.connect();
  console.log('🐰 RabbitMQ Service: READY');
} catch (error) {
  console.warn('⚠️  RabbitMQ not available, running without message broker');
}
```

### **Problema 4: Endpoint de wallet no accesible directamente**
**Síntoma:** Test de wallet fallaba con 404 - endpoint requería email como parámetro.  
**Causa raíz:** Solo existía `GET /wallet/balance/:email` que requiere pasar el email explícitamente.  
**Solución:** Crear nuevo endpoint `GET /wallet` que usa el email del JWT automáticamente.

```typescript
router.get('/wallet', authenticate, async (req: Request, res: Response) => {
  const email = req.user!.email;
  const userId = req.user!.userId;
  // ... obtiene wallet del Core usando el email del token
});
```

### **Problema 5: Estructura incorrecta de respuesta de Core**
**Síntoma:** `Cannot destructure property 'walletId' of 'coreResponse.data.data' as it is undefined`  
**Causa raíz:** Core devuelve `{ success, userId, email, balance }` directamente, no dentro de `.data.data`.  
**Solución:** Corregir destructuring en Web API:

```typescript
// Antes (incorrecto)
const { walletId, balance } = coreResponse.data.data;

// Después (correcto)
const { balance } = coreResponse.data;
```

---

## 📊 ARQUITECTURA DE SEGURIDAD

```
┌─────────────┐                    ┌─────────────┐
│   Browser   │◄──JWT (HS256)─────►│   Web API   │
└─────────────┘                    └──────┬──────┘
                                          │
                                  JWS (RS256)
                                 signed request
                                          │
                                          ▼
                                   ┌──────────┐
                                   │   Core   │
                                   └────┬─────┘
                                        │
                                    Verifica:
                                   1. Fetch JWKS
                                   2. Verify RSA
                                   3. Anti-replay
                                        │
                                        ▼
                                   ┌─────────┐
                                   │  Redis  │ (JTI store)
                                   └─────────┘
```

---

## 📝 COMANDOS ÚTILES

### **Iniciar servicios:**
```bash
docker-compose up -d redis mysql core
docker run -d --name wlsb-web-api-oauth -p 3000:3000 \
  --network wlsb-network \
  -e GOOGLE_CLIENT_ID="..." \
  -e GOOGLE_CLIENT_SECRET="..." \
  -e GOOGLE_REDIRECT_URI="http://localhost:3000/auth/external/callback" \
  wlsb-web-api:latest

docker network connect wlsb-network wlsb-web-api-oauth --alias web-api
```

### **Verificar OAuth flow:**
```bash
# Test manual en navegador
http://localhost:3000/auth/google/login

# Verificar logs
docker logs wlsb-web-api-oauth --tail 50
docker logs wlsb-core --tail 50

# Test automatizado
.\test-oauth-complete.ps1
```

### **Debug:**
```bash
# Verificar conectividad Core → Web API
docker exec wlsb-core ping -c 2 web-api
docker exec wlsb-core wget -O- http://web-api:3000/.well-known/jwks.json

# Verificar sesión Redis
docker exec wlsb-redis redis-cli GET "session:<userId>"
```

---

## 🚀 PRÓXIMOS PASOS (Día 13+)

1. **SSE (Server-Sent Events) para Broadcast de Odds**
   - Endpoint `/events/odds/stream`
   - RabbitMQ consumer → SSE push
   - Heartbeat cada 30s

2. **Mejoras OAuth**
   - Refresh tokens para OAuth
   - Logout endpoint con revocación de sesión
   - Manejo de múltiples proveedores OAuth (GitHub, Microsoft)

3. **Testing**
   - Tests unitarios de Passport strategy
   - Tests de integración OAuth flow
   - Tests E2E con mock de Google OAuth

---

## ✅ CHECKLIST DE COMPLETITUD

- [x] Instalación de dependencias OAuth (passport, passport-google-oauth20)
- [x] Configuración de Google Cloud Console
- [x] Implementación de OAuth config (oauth.ts)
- [x] Endpoints OAuth (/auth/google/login, /auth/external/callback)
- [x] Integración con Passport.js
- [x] Comunicación segura Web API → Core con JWS
- [x] Generación de JWT para sesión
- [x] Almacenamiento de sesión en Redis
- [x] Fix de tipos TypeScript
- [x] Configuración Docker con variables de entorno
- [x] Network alias para resolución DNS
- [x] Tests manuales exitosos
- [x] Tests automatizados (5/5 pasados - 100% exitoso)
- [x] Logs de diagnóstico implementados
- [x] Documentación completa
- [x] Endpoint GET /wallet agregado para acceso directo al wallet del usuario autenticado
- [x] Limpieza de código temporal y logs de debug

---

## 🎓 LECCIONES APRENDIDAS

1. **Docker Networking es crítico:** Los servicios deben poder resolver nombres DNS entre sí. Usar aliases cuando los nombres de contenedor no coinciden con los esperados.

2. **TypeScript + Passport.js:** Passport tiene definiciones de tipos estrictas. Mejor extender sus interfaces que redefinirlas.

3. **JWS vs JWT:** JWS (firma asimétrica) es ideal para comunicación inter-servicios donde el emisor y verificador son distintos. JWT (HMAC) es mejor para sesiones donde el mismo servicio emite y verifica.

4. **Anti-replay con JTI:** Esencial para prevenir ataques de replay en arquitecturas distribuidas. Redis con TTL es perfecto para esto.

5. **Graceful degradation:** Servicios opcionales (RabbitMQ) no deberían bloquear el startup en desarrollo.

---

## 📞 CONTACTO Y SOPORTE

**Repositorio:** IngSoft-AR/obligatorio-315078-289379-283558  
**Branch:** feature/AuthAndBroadcast  
**Última actualización:** 20 de noviembre de 2025, 02:57 UTC

---

**Estado final: ✅ DÍA 12 COMPLETADO - OAuth2 Google funcionando al 100%**
