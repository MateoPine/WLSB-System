# ADR-009: Google Gemini AI para Generación de Fixtures

## Estado
**Aceptado** - 2025-11-07

## Contexto

El sistema LSO (Live Sports Odds) necesita eventos deportivos realistas para testing y demostración. Los requisitos incluyen:

### Datos Necesarios
- **Eventos de fútbol**: 10-50 partidos por semana
- **Equipos reales**: Arsenal, Real Madrid, Bayern, etc.
- **Ligas reales**: Premier League, La Liga, Bundesliga
- **Odds coherentes**: 1.5-5.0 basados en equipos
- **Fechas consistentes**: Próximos 7 días
- **Venues realistas**: Estadios conocidos

### Problema

Opciones tradicionales para generar datos de prueba:

**Opción 1: Hardcoded Data**
```typescript
const fixtures = [
  { homeTeam: 'Arsenal', awayTeam: 'Chelsea', odds: { home: 2.1, draw: 3.2, away: 3.5 } },
  { homeTeam: 'Liverpool', awayTeam: 'Man United', odds: { home: 1.8, draw: 3.5, away: 4.2 } },
  // ... copiar 50 eventos manualmente
];
```

**Problemas**:
- ❌ Tedioso de mantener
- ❌ Odds estáticas (no realistas)
- ❌ Fechas hardcodeadas que expiran

**Opción 2: APIs Externas Reales**
```typescript
const response = await fetch('https://api.football-data.org/v4/matches');
```

**Problemas**:
- ❌ Requiere API keys de pago
- ❌ Rate limits estrictos (10 req/día gratis)
- ❌ Dependencia externa en producción
- ❌ GDPR/licensing de datos reales

## Decisión

**Usar Google Gemini 2.0 Flash para generar fixtures sintéticos**

### Por Qué Gemini

1. **Crédito gratuito**: Google AI Studio otorga **$300 USD de crédito** para experimentación
2. **Modelo rápido**: Gemini 2.0 Flash responde en <10 segundos
3. **Context window grande**: 1M tokens (puede generar 100s de partidos)
4. **Gratis para desarrollo**: Free tier generoso vs Anthropic/OpenAI

### Arquitectura

```
┌─────────────────────────────────────────┐
│    LSO Generator Service (Port 3004)    │
├─────────────────────────────────────────┤
│                                         │
│  POST /generate                         │
│    ↓                                    │
│  FixtureGeneratorService                │
│    ↓                                    │
│  GeminiClient.generateFixtures()        │
│    ↓                                    │
│  Prompt Engineering:                    │
│  "Genera 20 partidos de fútbol para    │
│   la próxima semana con equipos reales │
│   de Premier League, La Liga..."       │
│    ↓                                    │
│  ┌──────────────────────┐               │
│  │   Gemini 2.0 Flash   │               │
│  │ (Google AI Studio)   │               │
│  └──────────┬───────────┘               │
│             ↓                           │
│  Parse JSON response                    │
│    ↓                                    │
│  Validate with Zod schemas              │
│    ↓                                    │
│  Publish to RabbitMQ                    │
│    (lso.generator.output.queue)         │
└─────────────────────────────────────────┘
```

### Implementación

#### 1. GeminiClient

```typescript
class GeminiClient {
  private apiKey: string;
  private modelName = 'gemini-2.0-flash-exp';

  async generateFixtures(params: GenerateParams): Promise<Fixture[]> {
    const prompt = this.buildPrompt(params);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.modelName}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,  // Algo de variabilidad
            maxOutputTokens: 8000
          }
        })
      }
    );

    const data = await response.json();
    const text = data.candidates[0].content.parts[0].text;

    // Parse JSON desde respuesta
    const fixtures = this.parseFixturesFromText(text);

    return fixtures;
  }

  private buildPrompt(params: GenerateParams): string {
    return `
Genera ${params.count} partidos de fútbol realistas en formato JSON.

Requisitos:
- Equipos REALES de ${params.leagues.join(', ')}
- Fechas entre ${params.startDate} y ${params.endDate}
- Odds coherentes basadas en la fuerza de los equipos
- Venues (estadios) reales

Formato JSON:
{
  "fixtures": [
    {
      "event": {
        "eventId": "unique-id",
        "sport": "football",
        "league": "Premier League",
        "homeTeam": "Arsenal",
        "awayTeam": "Chelsea",
        "scheduledAt": "2025-11-10T15:00:00Z",
        "venue": "Emirates Stadium",
        "status": "scheduled"
      },
      "odds": [
        { "market": "match_winner", "selection": "home", "odds": 2.10 },
        { "market": "match_winner", "selection": "draw", "odds": 3.20 },
        { "market": "match_winner", "selection": "away", "odds": 3.50 }
      ]
    }
  ]
}

IMPORTANTE: Responde SOLO con el JSON, sin texto adicional.
    `.trim();
  }
}
```

**Archivo**: `lso-generator/src/clients/geminiClient.ts`

#### 2. Ejemplo de Respuesta

```json
{
  "fixtures": [
    {
      "event": {
        "eventId": "gem-001",
        "sport": "football",
        "league": "Premier League",
        "homeTeam": "Manchester City",
        "awayTeam": "Liverpool",
        "scheduledAt": "2025-11-10T17:30:00Z",
        "venue": "Etihad Stadium",
        "status": "scheduled"
      },
      "odds": [
        { "market": "match_winner", "selection": "home", "odds": 2.05 },
        { "market": "match_winner", "selection": "draw", "odds": 3.40 },
        { "market": "match_winner", "selection": "away", "odds": 3.30 }
      ]
    }
  ]
}
```

## Alternativas Consideradas

### Alternativa 1: Anthropic Claude

```typescript
const response = await anthropic.messages.create({
  model: "claude-3-5-sonnet-20250219",
  messages: [{ role: "user", content: prompt }]
});
```

**Rechazada por**:
- ❌ **Costo**: Sin crédito gratuito comparable a $300 de Google
- ❌ **Pricing**: $3/M tokens input vs Gemini Flash gratis (tier gratuito)
- ✅ **Mejor calidad**: Claude es superior, pero innecesario para fixtures sintéticos

### Alternativa 2: OpenAI GPT-4

```typescript
const response = await openai.chat.completions.create({
  model: "gpt-4-turbo",
  messages: [{ role: "user", content: prompt }]
});
```

**Rechazada por**:
- ❌ **Costo**: $10/M tokens (GPT-4) vs Gemini Flash gratis
- ❌ **Sin crédito gratuito**: OpenAI removió trial credits
- ❌ **Rate limits**: Más restrictivos en free tier
- ✅ **Mejor en razonamiento**: Pero no necesario para generación de datos

## Consecuencias

### Positivas ✅

1. **Costo cero en desarrollo**:
   - $300 de crédito gratuito en Google AI Studio
   - Suficiente para ~10M tokens (100k fixtures)

2. **Datos realistas**:
   - Equipos, ligas, estadios reales
   - Odds coherentes basadas en contexto

3. **Flexibilidad**:
   - Cambiar prompt para agregar nuevos deportes
   - Generar eventos con lesiones, clima, etc.

4. **Velocidad**:
   - Gemini 2.0 Flash: <10s para 20 partidos
   - Suficientemente rápido para testing

5. **No dependencias externas críticas**:
   - Si Gemini falla, usamos fixtures cacheados
   - No impacta producción (solo generación)

### Negativas ❌

1. **Latencia variable**:
   - API externa: 5-20 segundos
   - **Mitigado**: Generación es background job, no user-facing

2. **Calidad inconsistente**:
   - AI puede generar odds ilógicas ocasionalmente
   - **Mitigado**: Validación con Zod schemas, re-generación si inválido

3. **Dependencia de Google**:
   - Si Google AI Studio depreca Gemini, hay que migrar
   - **Mitigado**: Abstracción `GeminiClient` facilita swap

4. **Cuota limitada**:
   - Free tier: 60 requests/minuto
   - **Aceptable**: Solo generamos fixtures 1-2 veces/día

5. **No determinístico**:
   - Cada generación produce diferentes partidos
   - **Feature, not bug**: Más variedad en testing

## Configuración

```yaml
# docker-compose.yml
lso-generator:
  environment:
    GEMINI_API_KEY: ${GEMINI_API_KEY:-}
    OUTPUT_DIR: /app/generated

# .env
GEMINI_API_KEY=your-key-from-ai-studio
# Get your key from: https://makersuite.google.com/app/apikey
```

### Obtener API Key

1. Ir a [Google AI Studio](https://makersuite.google.com/)
2. Crear proyecto nuevo
3. Obtener API key (gratis, $300 de crédito)
4. Agregar a `.env`

## Validación

```typescript
const FixtureSchema = z.object({
  event: z.object({
    eventId: z.string(),
    sport: z.enum(['football', 'basketball']),
    league: z.string(),
    homeTeam: z.string().min(2),
    awayTeam: z.string().min(2),
    scheduledAt: z.string().datetime(),
    venue: z.string(),
    status: z.enum(['scheduled', 'live', 'finished'])
  }),
  odds: z.array(z.object({
    market: z.string(),
    selection: z.string(),
    odds: z.number().min(1.01).max(100.0)
  }))
});

// Validar respuesta de Gemini
const validated = FixtureSchema.array().parse(fixtures);
```

## Casos de Uso

1. **Testing**: Generar fixtures para smoke tests
2. **Demo**: Mostrar plataforma con datos realistas
3. **Load testing**: Generar 1000s de eventos para performance testing
4. **Development**: Seed database con datos variados

## Referencias

- [Google AI Studio](https://makersuite.google.com/)
- [Gemini API Documentation](https://ai.google.dev/docs)
- [Gemini 2.0 Flash Model Card](https://ai.google.dev/models/gemini)
- Código fuente:
  - `lso-generator/src/clients/geminiClient.ts`
  - `lso-generator/src/services/fixtureGeneratorService.ts`

## Notas

- Gemini 2.0 Flash es el modelo más rápido de Google (lower cost que Pro)
- La API key NO debe commitearse a Git (`.gitignore`)
- El sistema funciona sin Gemini (puede usar fixtures pre-generados)
- Future: Migrar a Claude si Google depreca free tier

---

**Última actualización**: 2025-11-07
**Autor**: Equipo WLSB
**Estado**: Aceptado
