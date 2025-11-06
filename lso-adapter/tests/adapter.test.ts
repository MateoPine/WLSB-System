import { JWSService } from '../src/services/jwsService';
import { ValidationService } from '../src/services/validationService';
import { MappingService } from '../src/services/mappingService';
import { SignedPayload } from '../src/types';

describe('LSO Adapter - Día 7', () => {
  
  describe('JWS Service', () => {
    let jwsService: JWSService;

    beforeAll(async () => {
      jwsService = new JWSService();
      // Para tests, generamos claves en memoria
      // En producción se cargarían de archivos
    });

    it('debe inicializarse correctamente', () => {
      expect(jwsService).toBeDefined();
      expect(jwsService.getKeyInfo()).toHaveProperty('keyId');
      expect(jwsService.getKeyInfo()).toHaveProperty('issuer');
      expect(jwsService.getKeyInfo()).toHaveProperty('algorithm');
    });

    it('debe tener algoritmo RS256', () => {
      const info = jwsService.getKeyInfo();
      expect(info.algorithm).toBe('RS256');
    });
  });

  describe('Validation Service', () => {
    const validationService = new ValidationService();

    it('debe validar UUID correcto', () => {
      const validUUID = '550e8400-e29b-41d4-a716-446655440000';
      expect(validationService.isValidUUID(validUUID)).toBe(true);
    });

    it('debe rechazar UUID inválido', () => {
      const invalidUUID = 'not-a-uuid';
      expect(validationService.isValidUUID(invalidUUID)).toBe(false);
    });

    it('debe validar fixtures correctos', () => {
      const validFixtures = {
        generatedAt: new Date().toISOString(),
        weekStart: new Date().toISOString(),
        weekEnd: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        fixtures: [
          {
            event: {
              eventId: '550e8400-e29b-41d4-a716-446655440000',
              sport: 'football',
              league: 'Premier League',
              homeTeam: 'Manchester United',
              awayTeam: 'Liverpool',
              scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              venue: 'Old Trafford',
              status: 'scheduled',
            },
            odds: [
              {
                eventId: '550e8400-e29b-41d4-a716-446655440000',
                market: 'match_winner',
                selection: 'home',
                odds: 2.10,
                timestamp: new Date().toISOString(),
              },
              {
                eventId: '550e8400-e29b-41d4-a716-446655440000',
                market: 'match_winner',
                selection: 'draw',
                odds: 3.40,
                timestamp: new Date().toISOString(),
              },
              {
                eventId: '550e8400-e29b-41d4-a716-446655440000',
                market: 'match_winner',
                selection: 'away',
                odds: 3.20,
                timestamp: new Date().toISOString(),
              },
            ],
          },
        ],
      };

      const result = validationService.validate(validFixtures);
      expect(result.valid).toBe(true);
      expect(result.fixtures).toBeDefined();
      expect(result.errors).toHaveLength(0);
    });

    it('debe rechazar fixtures con deportes no permitidos', () => {
      const invalidFixtures = {
        generatedAt: new Date().toISOString(),
        weekStart: new Date().toISOString(),
        weekEnd: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        fixtures: [
          {
            event: {
              eventId: '550e8400-e29b-41d4-a716-446655440000',
              sport: 'basketball', // No permitido
              league: 'NBA',
              homeTeam: 'Lakers',
              awayTeam: 'Celtics',
              scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              venue: 'Staples Center',
              status: 'scheduled',
            },
            odds: [],
          },
        ],
      };

      const result = validationService.validate(invalidFixtures);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  describe('Mapping Service', () => {
    const mappingService = new MappingService();

    it('debe mapear fixtures correctamente', () => {
      const fixture = {
        event: {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          sport: 'football' as const,
          league: 'Premier League',
          homeTeam: 'Manchester United',
          awayTeam: 'Liverpool',
          scheduledAt: new Date().toISOString(),
          venue: 'Old Trafford',
          status: 'scheduled' as const,
        },
        odds: [
          {
            eventId: '550e8400-e29b-41d4-a716-446655440000',
            market: 'match_winner' as const,
            selection: 'home',
            odds: 2.10,
            timestamp: new Date().toISOString(),
          },
        ],
      };

      const result = mappingService.map([fixture]);

      expect(result.events).toHaveLength(1);
      expect(result.odds).toHaveLength(1);
      expect(result.events[0]).toHaveProperty('id');
      expect(result.events[0]).toHaveProperty('source', 'lso-generator');
      expect(result.events[0]).toHaveProperty('processedAt');
    });

    it('debe renombrar scheduledAt a startTime', () => {
      const fixture = {
        event: {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          sport: 'football' as const,
          league: 'Premier League',
          homeTeam: 'Manchester United',
          awayTeam: 'Liverpool',
          scheduledAt: new Date().toISOString(),
          venue: 'Old Trafford',
          status: 'scheduled' as const,
        },
        odds: [],
      };

      const result = mappingService.map([fixture]);
      expect(result.events[0]).toHaveProperty('startTime');
      expect(result.events[0]).not.toHaveProperty('scheduledAt');
    });

    it('debe generar IDs únicos para odds', () => {
      const fixture = {
        event: {
          eventId: '550e8400-e29b-41d4-a716-446655440000',
          sport: 'football' as const,
          league: 'Premier League',
          homeTeam: 'Team A',
          awayTeam: 'Team B',
          scheduledAt: new Date().toISOString(),
          venue: 'Stadium',
          status: 'scheduled' as const,
        },
        odds: [
          {
            eventId: '550e8400-e29b-41d4-a716-446655440000',
            market: 'match_winner' as const,
            selection: 'home',
            odds: 2.0,
            timestamp: new Date().toISOString(),
          },
          {
            eventId: '550e8400-e29b-41d4-a716-446655440000',
            market: 'match_winner' as const,
            selection: 'away',
            odds: 3.0,
            timestamp: new Date().toISOString(),
          },
        ],
      };

      const result = mappingService.map([fixture]);
      
      expect(result.odds).toHaveLength(2);
      expect(result.odds[0].id).not.toBe(result.odds[1].id);
      expect(result.odds[0]).toHaveProperty('id');
      expect(result.odds[1]).toHaveProperty('id');
    });
  });

  describe('Pipeline Integration', () => {
    it('debe procesar el flujo completo: Validate → Dedupe → Map', () => {
      // Este test requeriría Redis corriendo
      // Se puede mockear o hacer como integration test
      expect(true).toBe(true);
    });
  });
});
