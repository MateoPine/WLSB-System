import { FixtureGeneratorService } from '../src/services/fixtureGeneratorService';
import { WeeklyFixtures, EventSchema, OddsSchema, FixtureSchema } from '../src/types';

// Mock del cliente de Gemini para tests
jest.mock('../src/clients/geminiClient', () => {
  return {
    GeminiClient: jest.fn().mockImplementation(() => {
      return {
        generateWeeklyFixtures: jest.fn().mockResolvedValue(createMockWeeklyFixtures()),
      };
    }),
  };
});

/**
 * Crea fixtures mock de fútbol para testing
 */
function createMockWeeklyFixtures(count: number = 3): WeeklyFixtures {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const nextWeek = new Date(tomorrow);
  nextWeek.setDate(tomorrow.getDate() + 7);

  const leagues = ['Premier League', 'La Liga', 'Serie A'];
  const fixtures = [];
  
  for (let i = 0; i < count; i++) {
    const eventDate = new Date(tomorrow);
    eventDate.setDate(tomorrow.getDate() + i);
    eventDate.setHours(20, 0, 0, 0);
    
    const eventId = `550e8400-e29b-41d4-a716-44665544000${i}`;
    
    fixtures.push({
      event: {
        eventId,
        sport: 'football' as const,
        league: leagues[i % leagues.length],
        homeTeam: `Home Team ${i + 1}`,
        awayTeam: `Away Team ${i + 1}`,
        scheduledAt: eventDate.toISOString(),
        venue: `Stadium ${i + 1}`,
        status: 'scheduled' as const,
      },
      odds: [
        {
          eventId,
          market: 'match_winner' as const,
          selection: 'home',
          odds: 2.10 + (i * 0.1),
          timestamp: now.toISOString(),
        },
        {
          eventId,
          market: 'match_winner' as const,
          selection: 'draw',
          odds: 3.40 + (i * 0.1),
          timestamp: now.toISOString(),
        },
        {
          eventId,
          market: 'match_winner' as const,
          selection: 'away',
          odds: 3.20 + (i * 0.1),
          timestamp: now.toISOString(),
        },
        {
          eventId,
          market: 'over_under' as const,
          selection: 'over_2.5',
          odds: 1.95,
          timestamp: now.toISOString(),
        },
        {
          eventId,
          market: 'both_teams_score' as const,
          selection: 'yes',
          odds: 1.80,
          timestamp: now.toISOString(),
        },
      ],
    });
  }

  return {
    generatedAt: now.toISOString(),
    weekStart: tomorrow.toISOString(),
    weekEnd: nextWeek.toISOString(),
    fixtures,
  };
}

describe('FixtureGeneratorService - Gemini + Solo Fútbol', () => {
  let service: FixtureGeneratorService;

  beforeEach(() => {
    service = new FixtureGeneratorService('test-key', '/tmp/test-generated');
  });

  describe('generateWeeklyFixtures', () => {
    it('debe generar fixtures de fútbol con estructura correcta', async () => {
      const fixtures = await service.generateWeeklyFixtures(20);

      expect(fixtures).toBeDefined();
      expect(fixtures.fixtures).toBeInstanceOf(Array);
      expect(fixtures.generatedAt).toBeDefined();
      expect(fixtures.weekStart).toBeDefined();
      expect(fixtures.weekEnd).toBeDefined();
    });

    it('debe generar al menos 1 fixture', async () => {
      const fixtures = await service.generateWeeklyFixtures(5);
      expect(fixtures.fixtures.length).toBeGreaterThan(0);
    });

    it('todos los eventos deben ser de fútbol', async () => {
      const fixtures = await service.generateWeeklyFixtures(5);
      
      fixtures.fixtures.forEach((fixture) => {
        expect(fixture.event.sport).toBe('football');
      });
    });

    it('debe incluir odds para cada evento (idealmente 5)', async () => {
      const fixtures = await service.generateWeeklyFixtures(1);
      
      fixtures.fixtures.forEach((fixture) => {
        expect(fixture.odds).toBeInstanceOf(Array);
        expect(fixture.odds.length).toBeGreaterThanOrEqual(3);
        // Idealmente 5: 3 match_winner + 1 over_under + 1 both_teams_score
      });
    });
  });

  describe('validateFixtures', () => {
    it('debe validar fixtures correctos de fútbol', async () => {
      const fixtures = await service.generateWeeklyFixtures(5);
      const validation = service.validateFixtures(fixtures);

      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('debe rechazar eventos que no sean fútbol', () => {
      const fixtures = createMockWeeklyFixtures(1);
      // @ts-ignore - forzar deporte inválido para test
      fixtures.fixtures[0].event.sport = 'basketball';

      const validation = service.validateFixtures(fixtures);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('NO es fútbol'))).toBe(true);
    });

    it('debe detectar fixtures sin suficientes odds', () => {
      const invalidFixtures: WeeklyFixtures = {
        ...createMockWeeklyFixtures(1),
        fixtures: [
          {
            ...createMockWeeklyFixtures(1).fixtures[0],
            odds: [], // Sin odds
          },
        ],
      };

      const validation = service.validateFixtures(invalidFixtures);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('menos de 3'))).toBe(true);
    });

    it('debe detectar odds inválidos (fuera de rango)', () => {
      const fixtures = createMockWeeklyFixtures(1);
      fixtures.fixtures[0].odds[0].odds = 0.5; // Odds inválido (< 1.01)

      const validation = service.validateFixtures(fixtures);
      expect(validation.valid).toBe(false);
      expect(validation.errors.some(e => e.includes('Odds inválido'))).toBe(true);
    });
  });

  describe('Schemas Zod - Solo Fútbol', () => {
    describe('EventSchema', () => {
      it('debe validar un evento de fútbol correcto', () => {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);

        const event = {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          sport: 'football',
          league: 'Premier League',
          homeTeam: 'Manchester United',
          awayTeam: 'Liverpool',
          scheduledAt: tomorrow.toISOString(),
          venue: 'Old Trafford',
          status: 'scheduled',
        };

        const result = EventSchema.safeParse(event);
        expect(result.success).toBe(true);
      });

      it('debe rechazar deportes que no sean fútbol', () => {
        const event = {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          sport: 'basketball', // No permitido
          league: 'NBA',
          homeTeam: 'Lakers',
          awayTeam: 'Celtics',
          scheduledAt: new Date().toISOString(),
          venue: 'Staples Center',
          status: 'scheduled',
        };

        const result = EventSchema.safeParse(event);
        expect(result.success).toBe(false);
      });
    });

    describe('OddsSchema', () => {
      it('debe validar odds correctos', () => {
        const odds = {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          market: 'match_winner',
          selection: 'home',
          odds: 2.50,
          timestamp: new Date().toISOString(),
        };

        const result = OddsSchema.safeParse(odds);
        expect(result.success).toBe(true);
      });

      it('debe validar mercados de fútbol válidos', () => {
        const markets = ['match_winner', 'over_under', 'both_teams_score'];
        
        markets.forEach(market => {
          const odds = {
            eventId: '550e8400-e29b-41d4-a716-446655440000',
            market,
            selection: 'home',
            odds: 2.00,
            timestamp: new Date().toISOString(),
          };

          const result = OddsSchema.safeParse(odds);
          expect(result.success).toBe(true);
        });
      });
    });
  });

  describe('getOddsStatistics', () => {
    it('debe calcular estadísticas correctas', async () => {
      const fixtures = await service.generateWeeklyFixtures(5);
      const stats = service.getOddsStatistics(fixtures);

      expect(stats.total).toBeGreaterThan(0);
      expect(stats.min).toBeGreaterThanOrEqual(1.01);
      expect(stats.max).toBeLessThanOrEqual(100);
      expect(stats.avg).toBeGreaterThan(0);
      expect(stats.median).toBeGreaterThan(0);
    });
  });
});
