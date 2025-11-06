import { GoogleGenAI } from '@google/genai';
import { WeeklyFixtures, WeeklyFixturesSchema } from '../types';
import { v4 as uuidv4 } from 'uuid';

export class GeminiClient {
  private ai: GoogleGenAI;
  private modelName: string = 'gemini-2.5-flash';

  constructor(apiKey?: string) {
    this.ai = new GoogleGenAI(apiKey ? { apiKey } : {});
  }

  /**
   * Genera fixtures semanales usando Gemini con structured output
   */
  async generateWeeklyFixtures(eventsCount: number = 20): Promise<WeeklyFixtures> {
    console.log(`🤖 Llamando a Gemini para generar ${eventsCount} partidos de fútbol...`);
    
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() + 1);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);

    const prompt = `Generate ${eventsCount} realistic football matches with teams and odds.

Format: One match per line
Pattern: HomeTeam vs AwayTeam | League | Venue | OddsHome OddsDraw OddsAway

Examples:
Liverpool vs Manchester City | Premier League | Anfield | 2.10 3.40 3.20
Real Madrid vs Barcelona | La Liga | Santiago Bernabéu | 1.95 3.50 4.10

Requirements:
- Use real teams from: Premier League, La Liga, Serie A, Bundesliga, Ligue 1
- Home odds: 1.8-3.0, Draw: 3.0-3.8, Away: 2.0-5.0
- Realistic odds (favorites have lower odds)
- ${eventsCount} matches total`;

    const params: any = {
      model: this.modelName,
      contents: prompt,
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 1500, // Mucho menos tokens = más rápido
      },
    };

    const response = await this.ai.models.generateContent(params);
    const responseText = response.text ?? '';
    
    if (!responseText) {
      throw new Error('Respuesta de Gemini vacía');
    }

    console.log('📝 Datos recibidos de Gemini');

    // Parsear líneas y construir fixtures localmente
    const lines = responseText.trim().split('\n').filter(l => l.includes('|'));
    const fixtures = [];

    for (let i = 0; i < Math.min(lines.length, eventsCount); i++) {
      const line = lines[i].trim();
      const parts = line.split('|').map(p => p.trim());
      
      if (parts.length < 4) continue;

      const [teams, league, venue, oddsStr] = parts;
      const [homeTeam, awayTeam] = teams.split(' vs ').map(t => t.trim());
      const oddsParts = oddsStr.split(/\s+/);
      
      if (!homeTeam || !awayTeam || oddsParts.length < 3) continue;

      const homeOdds = parseFloat(oddsParts[0]) || 2.0;
      const drawOdds = parseFloat(oddsParts[1]) || 3.3;
      const awayOdds = parseFloat(oddsParts[2]) || 3.5;

      const eventId = uuidv4();
      const scheduledAt = new Date(weekStart.getTime() + Math.random() * 7 * 24 * 60 * 60 * 1000);

      fixtures.push({
        event: {
          eventId,
          sport: 'football' as const,
          league: league || 'Premier League',
          homeTeam,
          awayTeam,
          scheduledAt: scheduledAt.toISOString(),
          venue: venue || `${homeTeam} Stadium`,
          status: 'scheduled' as const
        },
        odds: [
          {
            eventId,
            market: 'match_winner' as const,
            selection: 'home',
            odds: homeOdds,
            timestamp: now.toISOString()
          },
          {
            eventId,
            market: 'match_winner' as const,
            selection: 'draw',
            odds: drawOdds,
            timestamp: now.toISOString()
          },
          {
            eventId,
            market: 'match_winner' as const,
            selection: 'away',
            odds: awayOdds,
            timestamp: now.toISOString()
          },
          {
            eventId,
            market: 'over_under' as const,
            selection: Math.random() > 0.5 ? 'over_2.5' : 'under_2.5',
            odds: 1.6 + Math.random() * 0.7,
            timestamp: now.toISOString()
          },
          {
            eventId,
            market: 'both_teams_score' as const,
            selection: Math.random() > 0.5 ? 'yes' : 'no',
            odds: 1.6 + Math.random() * 0.9,
            timestamp: now.toISOString()
          }
        ]
      });
    }

    if (fixtures.length < eventsCount * 0.5) {
      throw new Error(`Solo se generaron ${fixtures.length} fixtures válidos (mínimo: ${Math.ceil(eventsCount * 0.5)})`);
    }

    console.log(`✅ ${fixtures.length} fixtures construidos localmente`);

    return {
      generatedAt: now.toISOString(),
      weekStart: weekStart.toISOString(),
      weekEnd: weekEnd.toISOString(),
      fixtures: fixtures.slice(0, eventsCount)
    };
  }

  /**
   * Construye un prompt compacto y eficiente
   */
  private buildCompactPrompt(eventsCount: number, weekStart: Date, weekEnd: Date): string {
    const now = new Date();
    
    return `Generate ${eventsCount} realistic football (soccer) match fixtures for a betting platform.

Requirements:
- Exactly ${eventsCount} fixtures
- Scheduled between ${weekStart.toISOString()} and ${weekEnd.toISOString()}
- Use real teams from: Premier League, La Liga, Serie A, Bundesliga, Ligue 1
- Each fixture needs:
  * event: eventId (any UUID), sport="football", league, homeTeam, awayTeam, scheduledAt, venue, status="scheduled"
  * odds array with 5 items:
    - 3x match_winner: selections "home" (odds 1.8-3.0), "draw" (3.0-3.8), "away" (2.0-5.0)
    - 1x over_under: "over_2.5" or "under_2.5" (odds 1.6-2.3)
    - 1x both_teams_score: "yes" or "no" (odds 1.6-2.5)
- All timestamps: ${now.toISOString()}
- Make odds realistic (favorites have lower odds)

Return ONLY valid JSON matching the schema. No explanations.`;
  }

  /**
   * Define el schema JSON para structured output
   */
  private getResponseSchema(): any {
    return {
      type: 'object',
      properties: {
        fixtures: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              event: {
                type: 'object',
                properties: {
                  eventId: { type: 'string' },
                  sport: { type: 'string', enum: ['football'] },
                  league: { type: 'string' },
                  homeTeam: { type: 'string' },
                  awayTeam: { type: 'string' },
                  scheduledAt: { type: 'string', format: 'date-time' },
                  venue: { type: 'string' },
                  status: { type: 'string', enum: ['scheduled'] }
                },
                required: ['eventId', 'sport', 'league', 'homeTeam', 'awayTeam', 'scheduledAt', 'venue', 'status']
              },
              odds: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    eventId: { type: 'string' },
                    market: { type: 'string', enum: ['match_winner', 'over_under', 'both_teams_score'] },
                    selection: { type: 'string' },
                    odds: { type: 'number', minimum: 1.01, maximum: 100 },
                    timestamp: { type: 'string', format: 'date-time' }
                  },
                  required: ['eventId', 'market', 'selection', 'odds', 'timestamp']
                },
                minItems: 5
              }
            },
            required: ['event', 'odds']
          }
        }
      },
      required: ['fixtures']
    };
  }
}