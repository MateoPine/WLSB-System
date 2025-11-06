# ⚽ LSO Generator - Live Sports Oracle (Gemini + Solo Fútbol)

Generador de fixtures de **FÚTBOL** usando **Google Gemini AI** (GRATIS) para la plataforma WLSB.

**Sprint 2 - Día 6** ✅

---

## 📋 Características

✅ **GRATIS**: Usa Google AI Studio (sin cargos)  
✅ **Solo Fútbol**: Genera únicamente partidos de fútbol/soccer  
✅ Genera 20 partidos semanales usando Gemini  
✅ Soporta ligas: Premier League, La Liga, Serie A, Bundesliga, Ligue 1, y más  
✅ Genera 5 odds por partido (match_winner, over_under, both_teams_score)  
✅ Validación estricta con Zod schemas  
✅ Output en JSON estructurado  
✅ Tests automatizados con Jest  
✅ TypeScript con tipos estrictos  

---

## 🆓 Obtener API Key GRATIS

1. Ve a **Google AI Studio**: https://aistudio.google.com/app/apikey
2. Haz clic en "Create API Key"
3. Copia tu API key
4. ¡Listo! Es completamente gratis

**Límites gratuitos de Gemini:**
- 15 requests por minuto
- 1 millón de tokens por día
- Más que suficiente para este proyecto

---

## 🚀 Instalación

### Paso 1: Instalar dependencias

```bash
cd lso-generator-gemini
npm install
```

### Paso 2: Configurar API Key

```bash
cp .env.example .env
```

Edita `.env`:

```env
GOOGLE_API_KEY=tu-api-key-de-google-ai-studio
EVENTS_PER_WEEK=20
OUTPUT_DIR=./generated
```

---

## 🎮 Uso

### Generar fixtures de fútbol

```bash
npm run generate
```

Esto genera 20 partidos de fútbol con odds y los guarda en `./generated/`

### Ejecutar tests

```bash
npm test
```

### Modo desarrollo

```bash
npm run dev
```

---

## 📁 Estructura del Output

```json
{
  "generatedAt": "2025-11-04T10:00:00.000Z",
  "weekStart": "2025-11-05T00:00:00.000Z",
  "weekEnd": "2025-11-12T00:00:00.000Z",
  "fixtures": [
    {
      "event": {
        "eventId": "550e8400-e29b-41d4-a716-446655440000",
        "sport": "football",
        "league": "Premier League",
        "homeTeam": "Manchester United",
        "awayTeam": "Liverpool",
        "scheduledAt": "2025-11-05T20:00:00Z",
        "venue": "Old Trafford",
        "status": "scheduled"
      },
      "odds": [
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "match_winner",
          "selection": "home",
          "odds": 2.10,
          "timestamp": "2025-11-04T10:00:00.000Z"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "match_winner",
          "selection": "draw",
          "odds": 3.40,
          "timestamp": "2025-11-04T10:00:00.000Z"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "match_winner",
          "selection": "away",
          "odds": 3.20,
          "timestamp": "2025-11-04T10:00:00.000Z"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "over_under",
          "selection": "over_2.5",
          "odds": 1.95,
          "timestamp": "2025-11-04T10:00:00.000Z"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "both_teams_score",
          "selection": "yes",
          "odds": 1.80,
          "timestamp": "2025-11-04T10:00:00.000Z"
        }
      ]
    }
  ]
}
```

---

## ⚽ Ligas Soportadas

- **Premier League** (Inglaterra)
- **La Liga** (España)
- **Serie A** (Italia)
- **Bundesliga** (Alemania)
- **Ligue 1** (Francia)
- **Liga Profesional Argentina**
- **Brasileirão** (Brasil)
- **Eredivisie** (Holanda)
- **Primeira Liga** (Portugal)
- **Champions League**

---

## 🎯 Mercados de Apuestas

Cada partido incluye **5 odds**:

### 1. Match Winner (3 opciones)
- `home`: Gana el equipo local
- `draw`: Empate
- `away`: Gana el visitante

### 2. Over/Under (1 opción)
- `over_2.5`: Más de 2.5 goles
- `under_2.5`: Menos de 2.5 goles

### 3. Both Teams Score (1 opción)
- `yes`: Ambos equipos marcan
- `no`: Al menos un equipo no marca

---

## 🔧 Estructura del Proyecto

```
lso-generator-gemini/
├── src/
│   ├── clients/
│   │   └── geminiClient.ts          # Cliente de Gemini
│   ├── services/
│   │   └── fixtureGeneratorService.ts  # Servicio principal
│   ├── types/
│   │   └── index.ts                 # Schemas (solo fútbol)
│   ├── scripts/
│   │   └── generateFixtures.ts      # Script ejecutable
│   └── index.ts
├── tests/
│   └── fixtureGenerator.test.ts     # Tests
├── generated/                       # Fixtures generados
├── .env.example
├── .env                            # Tu API key (no commitear)
├── package.json
├── tsconfig.json
├── jest.config.js
└── README.md
```

---

## 🐛 Troubleshooting

### Error: "Missing API key"

```bash
# 1. Obtén tu API key gratis
https://aistudio.google.com/app/apikey

# 2. Copia el template
cp .env.example .env

# 3. Edita .env y agrega tu key
GOOGLE_API_KEY=tu-key-aqui
```

### Error: "No JSON found in Gemini response"

**Causa**: A veces Gemini devuelve texto antes del JSON

**Solución**: El código ya maneja esto automáticamente. Si persiste, ejecuta de nuevo:

```bash
npm run generate
```

### Tests fallan

```bash
rm -rf node_modules
npm install
npm test
```

---

## 💡 ¿Por qué Gemini en lugar de Claude/OpenAI?

| Aspecto | Gemini | Claude | OpenAI |
|---------|--------|--------|--------|
| **Precio** | **GRATIS** | Pago | Pago |
| **Límite diario** | 1M tokens | Depende del plan | Depende del plan |
| **Calidad JSON** | Excelente | Excelente | Buena |
| **Equipos reales** | ✅ Conoce equipos | ✅ Conoce equipos | ✅ Conoce equipos |

---

## 📈 Próximos Pasos (Sprint 2)

- ✅ **Día 6**: LSO Generator (COMPLETADO)
- ⏭️ **Día 7**: LSO Adapter (JWS signing, JWKS)
- ⏭️ **Día 8**: LSO → RabbitMQ (Publisher, cron)
- ⏭️ **Día 9**: Core LSO Workers
- ⏭️ **Día 10**: Integration tests

---

## 🧪 Tests Incluidos

- ✅ Generación de fixtures
- ✅ Validación de estructura
- ✅ Solo fútbol (rechaza otros deportes)
- ✅ Validación de odds (rangos correctos)
- ✅ Validación de fechas
- ✅ UUIDs únicos
- ✅ Estadísticas de odds

Ejecutar:

```bash
npm test
```

---

## 📝 Ejemplo de Uso

```bash
# 1. Instalar
npm install

# 2. Configurar API key (GRATIS)
cp .env.example .env
# Editar .env con tu key de https://aistudio.google.com/app/apikey

# 3. Generar fixtures
npm run generate

# 4. Ver resultado
cat generated/fixtures-*.json
```

---

## ✨ Ventajas de Esta Versión

✅ **GRATIS**: No pagas nada  
✅ **Simple**: Solo fútbol, no otros deportes  
✅ **Realista**: Equipos y ligas reales  
✅ **Completo**: 5 odds por partido  
✅ **Validado**: Zod schemas + tests  
✅ **Documentado**: README completo  

---

## 📄 Licencia

Proyecto académico - Universidad ORT Uruguay  
Arquitectura de Software - 2025  

---

## 🙋 Preguntas Frecuentes

### ¿Es realmente gratis?
Sí, Google AI Studio ofrece acceso gratuito a Gemini con límites muy generosos.

### ¿Puedo generar más de 20 partidos?
Sí, cambia `EVENTS_PER_WEEK` en `.env`:

```env
EVENTS_PER_WEEK=50
```

### ¿Los equipos son reales?
Sí, Gemini conoce equipos reales de todas las ligas principales.

### ¿Puedo agregar más ligas?
Sí, edita `src/types/index.ts` y agrega las ligas que quieras al array `LEAGUES`.

---

**¡Listo para generar partidos! ⚽**

```bash
npm run generate
```
