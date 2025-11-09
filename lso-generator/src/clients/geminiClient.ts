import { GoogleGenAI } from '@google/genai';
import { WeeklyFixtures, LEAGUES } from '../types';
import { v4 as uuidv4 } from 'uuid';

export class GeminiClient {
  private ai: GoogleGenAI;
  private modelName: string = 'gemini-2.5-flash';

  constructor(apiKey?: string) {
    this.ai = new GoogleGenAI(apiKey ? { apiKey } : {});
  }

  /**
   * Generates weekly fixtures using Gemini
   */
  async generateWeeklyFixtures(eventsCount: number = 20): Promise<WeeklyFixtures> {
    console.log(`🤖 Calling Gemini to generate ${eventsCount} football matches...`);
    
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
- Use real teams from: ${LEAGUES.join(', ')}
- Home odds: 1.8-3.0, Draw: 3.0-3.8, Away: 2.0-5.0
- Realistic odds (favorites have lower odds)
- ${eventsCount} matches total`;

    const params: any = {
      model: this.modelName,
      contents: prompt,
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 1500,
      },
    };

    const response = await this.ai.models.generateContent(params);
    const responseText = response.text ?? '';
    
    if (!responseText) {
      throw new Error('Empty response from Gemini');
    }

    console.log('📝 Data received from Gemini');

    const lines = responseText.trim().split('\n').filter(l => l.includes('|'));
    const result = this.buildFixturesFromLines(lines, eventsCount, weekStart);
    return result;
  }

  /**
   * Build WeeklyFixtures from parsed lines.
   */
  private buildFixturesFromLines(lines: string[], eventsCount: number, weekStart: Date): WeeklyFixtures {
    const now = new Date();
    const fixtures: any[] = [];

    for (let i = 0; i < Math.min(lines.length, eventsCount); i++) {
      const line = lines[i].trim();
      const parts = line.split('|').map(p => p.trim());
      if (parts.length < 4) continue;

      const [teams, league, venue, oddsStr] = parts;
      const teamParts = teams.split(' vs ').map(t => t.trim());
      if (teamParts.length < 2) continue;

      const [homeTeam, awayTeam] = teamParts;
      const oddsParts = oddsStr.split(/\s+/);
      if (oddsParts.length < 3) continue;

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
          { eventId, market: 'match_winner' as const, selection: 'home', odds: homeOdds, timestamp: now.toISOString() },
          { eventId, market: 'match_winner' as const, selection: 'draw', odds: drawOdds, timestamp: now.toISOString() },
          { eventId, market: 'match_winner' as const, selection: 'away', odds: awayOdds, timestamp: now.toISOString() },
          { eventId, market: 'over_under' as const, selection: Math.random() > 0.5 ? 'over_2.5' : 'under_2.5', odds: 1.6 + Math.random() * 0.7, timestamp: now.toISOString() },
          { eventId, market: 'both_teams_score' as const, selection: Math.random() > 0.5 ? 'yes' : 'no', odds: 1.6 + Math.random() * 0.9, timestamp: now.toISOString() }
        ]
      });
    }

    if (fixtures.length < eventsCount * 0.5) {
      throw new Error(`Only ${fixtures.length} valid fixtures were generated (minimum required: ${Math.ceil(eventsCount * 0.5)})`);
    }

    const weekEnd = new Date(weekStart.getTime());
    weekEnd.setDate(weekStart.getDate() + 7);

    return {
      generatedAt: now.toISOString(),
      weekStart: weekStart.toISOString(),
      weekEnd: weekEnd.toISOString(),
      fixtures: fixtures.slice(0, eventsCount)
    };
  }
}