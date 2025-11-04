import { GoogleGenAI } from '@google/genai';
import { WeeklyFixtures, WeeklyFixturesSchema } from '../types';

export class GeminiClient {
  private ai: GoogleGenAI;
  private modelName: string = 'gemini-2.5-flash';

  constructor(apiKey?: string) {
    // El cliente obtiene la API key de la variable de entorno GEMINI_API_KEY si no se proporciona
    this.ai = new GoogleGenAI(apiKey ? { apiKey } : {});
  }

  /**
   * Genera fixtures semanales usando Gemini
   */
  async generateWeeklyFixtures(eventsCount: number = 20): Promise<WeeklyFixtures> {
    console.log(`🤖 Llamando a Gemini para generar ${eventsCount} partidos de fútbol...`);

    const prompt = this.buildPrompt(eventsCount);

    const response = await this.ai.models.generateContent({
      model: this.modelName,
      contents: prompt,
    });

    const responseText = response.text ?? '';

    console.log('📝 Respuesta recibida, extrayendo JSON...');

    if (!responseText) {
      console.error('❌ Respuesta de Gemini: respuesta vacía o indefinida');
      throw new Error('Respuesta de Gemini vacía');
    }

    // Intentar extraer JSON de bloques de código o texto plano
    const jsonMatch = responseText.match(/```json\n([\s\S]*?)\n```/) ||
                     responseText.match(/```\n([\s\S]*?)\n```/) ||
                     responseText.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      console.error('❌ Respuesta de Gemini:', responseText.substring(0, Math.min(500, responseText.length)));
      throw new Error('No se encontró JSON en la respuesta de Gemini');
    }

    const jsonText = jsonMatch[1] || jsonMatch[0];
    let parsedData;
    try {
      parsedData = JSON.parse(jsonText);
    } catch (err) {
      console.error('❌ Error parseando JSON:', err);
      throw err;
    }

    console.log('✅ JSON parseado correctamente');

    // Validar con Zod usando safeParse para mejor manejo de errores
    const validationResult = WeeklyFixturesSchema.safeParse(parsedData);

    if (!validationResult.success) {
      console.error('❌ Error de validación. Intentando recuperar fixtures válidos...');

      // Intentar validar fixture por fixture
      const validFixtures = [];
      const invalidFixtures = [];

      for (let i = 0; i < parsedData.fixtures.length; i++) {
        const fixtureData = {
          generatedAt: parsedData.generatedAt,
          weekStart: parsedData.weekStart,
          weekEnd: parsedData.weekEnd,
          fixtures: [parsedData.fixtures[i]]
        };

        const fixtureValidation = WeeklyFixturesSchema.safeParse(fixtureData);

        if (fixtureValidation.success) {
          validFixtures.push(parsedData.fixtures[i]);
        } else {
          invalidFixtures.push({
            index: i,
            fixture: parsedData.fixtures[i],
            errors: fixtureValidation.error.errors
          });
        }
      }

      // Mostrar fixtures inválidos
      console.warn(`⚠️  Se encontraron ${invalidFixtures.length} fixtures inválidos:`);
      invalidFixtures.forEach(({ index, fixture, errors }) => {
        console.warn(`   Fixture #${index + 1} (${fixture.event?.homeTeam || 'unknown'} vs ${fixture.event?.awayTeam || 'unknown'}):`);
        errors.forEach(err => {
          console.warn(`      - ${err.path.join('.')}: ${err.message}`);
          if (err.path.includes('eventId')) {
            const eventId = err.path[0] === 'fixtures'
              ? fixture.event?.eventId || fixture.odds?.[err.path[3]]?.eventId
              : 'unknown';
            console.warn(`        UUID inválido: ${eventId}`);
          }
        });
      });

      // Si tenemos suficientes fixtures válidos, continuar
      if (validFixtures.length >= eventsCount * 0.8) { // Al menos 80% de los solicitados
        console.log(`✅ Recuperados ${validFixtures.length} fixtures válidos de ${parsedData.fixtures.length} totales`);

        const validated = {
          generatedAt: parsedData.generatedAt,
          weekStart: parsedData.weekStart,
          weekEnd: parsedData.weekEnd,
          fixtures: validFixtures.slice(0, eventsCount) // Tomar solo la cantidad solicitada
        };

        console.log(`✅ Usando ${validated.fixtures.length} fixtures válidos`);
        return validated;
      } else {
        console.error(`❌ Solo se pudieron recuperar ${validFixtures.length} fixtures válidos (mínimo requerido: ${Math.ceil(eventsCount * 0.8)})`);
        throw new Error(`Validación fallida: solo ${validFixtures.length} fixtures válidos. Errores: ${JSON.stringify(validationResult.error.errors, null, 2)}`);
      }
    }

    console.log(`✅ Validación exitosa: ${validationResult.data.fixtures.length} fixtures generados`);

    // Si Gemini generó más de lo solicitado, tomar solo la cantidad correcta
    if (validationResult.data.fixtures.length > eventsCount) {
      console.warn(`⚠️  Gemini generó ${validationResult.data.fixtures.length} fixtures, pero solo se solicitaron ${eventsCount}. Tomando los primeros ${eventsCount}.`);
      validationResult.data.fixtures = validationResult.data.fixtures.slice(0, eventsCount);
    }

    return validationResult.data;
  }

  /**
   * Construye el prompt para Gemini
   */
  private buildPrompt(eventsCount: number): string {
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() + 1); // Empieza mañana
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);

    return `Eres un generador de datos de partidos de FÚTBOL para una plataforma de apuestas.

**IMPORTANTE**: Debes generar EXACTAMENTE ${eventsCount} partidos. Ni más ni menos. Cuenta bien: ${eventsCount} partidos en total.

**Requisitos OBLIGATORIOS:**

1. **CANTIDAD EXACTA**: Genera EXACTAMENTE ${eventsCount} partidos (verifica que el array tenga ${eventsCount} elementos)

2. **SOLO FÚTBOL**: Todos los eventos deben ser partidos de fútbol (soccer)

3. **Fechas**: Los partidos deben estar programados entre ${weekStart.toISOString()} y ${weekEnd.toISOString()}

4. **Ligas**: Usa SOLO estas ligas europeas y sudamericanas:
   - Premier League (Inglaterra)
   - La Liga (España)
   - Serie A (Italia)
   - Bundesliga (Alemania)
   - Ligue 1 (Francia)
   - Liga Profesional Argentina
   - Brasileirão (Brasil)

5. **Equipos**: Usa nombres REALES de equipos de las ligas mencionadas. Ejemplos:
   - Premier League: Manchester United, Liverpool, Chelsea, Arsenal, Manchester City
   - La Liga: Real Madrid, Barcelona, Atlético Madrid, Sevilla
   - Serie A: Juventus, Inter Milan, AC Milan, Napoli, Roma
   - Bundesliga: Bayern Munich, Borussia Dortmund, RB Leipzig
   - Ligue 1: PSG, Marseille, Lyon, Monaco

6. **Odds**: Para cada partido, proporciona EXACTAMENTE 3 mercados de apuestas:
   
   a) **match_winner** (3 opciones):
      - selection: "home" → odds entre 1.8-3.0 (favorito local)
      - selection: "draw" → odds entre 3.0-3.8 (empate)
      - selection: "away" → odds entre 2.0-5.0 (visitante)
   
   b) **over_under** (2 opciones, elige 1):
      - selection: "over_2.5" → odds entre 1.7-2.3
      - selection: "under_2.5" → odds entre 1.6-2.2
   
   c) **both_teams_score** (2 opciones, elige 1):
      - selection: "yes" → odds entre 1.6-2.2
      - selection: "no" → odds entre 1.7-2.5

7. **Realismo de odds**:
   - La suma de probabilidades implícitas debe ser > 100% (margen de la casa)
   - Favoritos claros: odds bajos (1.5-2.0)
   - Partidos equilibrados: odds similares (2.0-3.0)
   - Underdogs: odds altos (3.5-8.0)

8. **UUIDs**: Genera UUIDs únicos válidos (formato: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx donde y es 8, 9, a, o b).
   IMPORTANTE: Verifica que cada UUID sea válido según RFC 4122. Usa solo caracteres hexadecimales [0-9a-f].

9. **Horarios realistas**: Partidos entre las 12:00 y 22:00 UTC

**Formato de salida (JSON estricto):**

\`\`\`json
{
  "generatedAt": "${now.toISOString()}",
  "weekStart": "${weekStart.toISOString()}",
  "weekEnd": "${weekEnd.toISOString()}",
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
          "timestamp": "${now.toISOString()}"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "match_winner",
          "selection": "draw",
          "odds": 3.40,
          "timestamp": "${now.toISOString()}"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "match_winner",
          "selection": "away",
          "odds": 3.20,
          "timestamp": "${now.toISOString()}"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "over_under",
          "selection": "over_2.5",
          "odds": 1.95,
          "timestamp": "${now.toISOString()}"
        },
        {
          "eventId": "550e8400-e29b-41d4-a716-446655440000",
          "market": "both_teams_score",
          "selection": "yes",
          "odds": 1.80,
          "timestamp": "${now.toISOString()}"
        }
      ]
    }
  ]
}
\`\`\`

**IMPORTANTE - VERIFICA ANTES DE RESPONDER**:
- Genera EXACTAMENTE ${eventsCount} partidos completos de FÚTBOL (cuenta: ${eventsCount})
- Cada partido DEBE tener 5 odds (3 para match_winner + 1 para over_under + 1 para both_teams_score)
- Usa equipos y ligas reales de fútbol
- Retorna SOLO JSON válido, sin texto adicional
- Asegúrate de que todos los UUIDs sean diferentes Y válidos (RFC 4122)
- Estadios reales para cada equipo local
- CUENTA los elementos del array "fixtures" antes de responder: debe tener ${eventsCount} elementos

Genera EXACTAMENTE ${eventsCount} fixtures ahora en formato JSON:`;
  }
}
