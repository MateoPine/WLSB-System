# WLSB Core - TypeScript Migration

Este proyecto ha sido migrado completamente a **TypeScript** desde JavaScript.

## 🚀 Cambios Principales

### Estructura del Proyecto
- **Código fuente**: `src/` - Todo en TypeScript (`.ts`)
- **Código compilado**: `dist/` - JavaScript generado por el compilador
- **Configuración**: `tsconfig.json` - Configuración de TypeScript

### Scripts Actualizados

```bash
# Desarrollo con hot-reload
npm run dev

# Compilar TypeScript a JavaScript
npm run build

# Ejecutar aplicación compilada
npm start

# Ejecutar migraciones
npm run migrate

# Ejecutar seeders
npm run seed

# Ejecutar tests
npm test

# Ejecutar tests en modo watch
npm run test:watch
```

## 📦 Instalación

```bash
# Instalar dependencias
npm install

# Compilar TypeScript
npm run build

# Ejecutar migraciones
npm run migrate

# Ejecutar seeders (opcional)
npm run seed

# Iniciar servidor
npm start
```

## 🛠️ Desarrollo

Para desarrollo con hot-reload:

```bash
npm run dev
```

Esto usa `ts-node-dev` que recompila automáticamente cuando detecta cambios.

## 🏗️ Arquitectura TypeScript

### Modelos
Todos los modelos Sequelize ahora usan clases TypeScript con tipos completos:
```typescript
class User extends Model<UserAttributes, UserCreationAttributes> {
  public id!: string;
  public email!: string;
  // ...
}
```

### Repositorios
Repositorios con tipos de entrada y salida definidos:
```typescript
async create(userData: CreateUserData, transaction?: Transaction): Promise<User>
```

### Use Cases
Use cases con interfaces para parámetros y resultados:
```typescript
interface LoadWalletResult {
  success: boolean;
  transactionId: string;
  newBalance: number;
}
```

## 🧪 Testing

Los tests aún están en JavaScript (`.test.js`) pero pueden acceder al código TypeScript compilado gracias a `ts-jest`.

Para migrar tests a TypeScript, renombrarlos a `.test.ts` y agregar tipos.

## 📝 Variables de Entorno

Mismo formato que antes:
```env
NODE_ENV=development
PORT=3000
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=wlsb_user
MYSQL_PASSWORD=wlsb_secret
MYSQL_DATABASE=wlsb_core
MONGO_URL=mongodb://localhost:27017/wlsb_audit
RABBITMQ_URL=amqp://wlsb:wlsb_rabbitmq_password@localhost:5672
```

## 🔧 Configuración TypeScript

El proyecto usa configuración estricta de TypeScript:
- `strict: true` - Modo estricto activado
- `noUnusedLocals: true` - Error en variables no usadas
- `noImplicitReturns: true` - Error en funciones sin retorno explícito
- Source maps habilitados para debugging

## 📚 Tipos

Todos los tipos necesarios están instalados:
- `@types/node`
- `@types/express`
- `@types/jest`
- `@types/uuid`
- `@types/amqplib`

## 🐳 Docker

El Dockerfile se mantiene igual, solo cambia el comando de inicio a usar el código compilado.

## ⚠️ Migración Completa

Todos los archivos `.js` en `src/` han sido convertidos a `.ts`:
- ✅ Configuración (`config/`)
- ✅ Modelos (`models/`)
- ✅ Repositorios (`repositories/`)
- ✅ Use Cases (`use-cases/`)
- ✅ Rutas (`routes/`)
- ✅ Workers (`workers/`)
- ✅ App principal (`app.ts`)

Los archivos JavaScript originales pueden ser eliminados.
