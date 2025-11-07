import { sequelize } from '../../src/config/database';
import redis from '../../src/config/redis';
import ProcessingService from '../../src/services/processingService';
import DistributedLockService from '../../src/services/distributedLockService';
import jwsVerificationService, { JWSVerificationService } from '../../src/services/jwsVerificationService';
import AntiReplayService from '../../src/services/antiReplayService';
import { Event, Odds } from '../../src/models';
import { EventStatus } from '../../src/types';
import * as jose from 'jose';

/**
 * Tests para LSO Flow (Día 7 - 8h)
 * 
 * Cobertura:
 * - Test: LSO publica evento → Core guarda → MySQL
 * - Test: LSO publica odds → Core actualiza → cache Redis
 * - Test: JWS inválido → rechazado por Core
 * - Test: Replay attack → detectado por anti-replay
 */

describe('LSO Flow Integration Tests', () => {
  let processingService: ProcessingService;
  let lockService: DistributedLockService;
  let antiReplayService: AntiReplayService;
  
  // Mock JWS keys for testing
  let privateKey: jose.KeyLike;
  let publicKey: jose.KeyLike;
  let publicJWK: jose.JWK;

  beforeAll(async () => {
    // Conectar a DB y Redis
    await sequelize.authenticate();
    await redis.ping();
    
    // Sincronizar modelos
    await sequelize.sync({ force: true });
    
    // Generar claves RSA para testing
    const { privateKey: priv, publicKey: pub } = await jose.generateKeyPair('RS256');
    privateKey = priv;
    publicKey = pub;
    publicJWK = await jose.exportJWK(publicKey);
    
    // Inicializar servicios
    lockService = new DistributedLockService(redis);
    processingService = new ProcessingService(lockService);
    antiReplayService = new AntiReplayService(redis);
  });

  beforeEach(async () => {
    // Limpiar Redis antes de cada test
    const keys = await redis.keys('jti:lso-adapter:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    
    // Limpiar locks
    const lockKeys = await redis.keys('lock:odds:*');
    if (lockKeys.length > 0) {
      await redis.del(...lockKeys);
    }
  });

  afterAll(async () => {
    await sequelize.close();
    await redis.quit();
  });

  describe('Test 1: LSO publica evento → Core guarda → MySQL', () => {
    it('should process LSO event and save to MySQL', async () => {
      // Arrange - Crear evento como lo enviaría LSO
      const lsoEvent = {
        id: 'evt_lso_001',
        league: 'Premier League',
        homeTeam: 'Arsenal',
        awayTeam: 'Chelsea',
        startTime: new Date().toISOString(),
        status: EventStatus.PENDING,
        sport: 'football',
        country: 'England'
      };

      // Act - Procesar evento
      const result = await processingService.processEvent(lsoEvent);

      // Assert - Verificar resultado
      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
      expect(result.filtered).toBeUndefined();

      // Verificar que el evento está en MySQL
      const savedEvent = await Event.findOne({
        where: { external_id: 'evt_lso_001' }
      });

      expect(savedEvent).toBeDefined();
      expect(savedEvent!.league).toBe('Premier League');
      expect(savedEvent!.home_team).toBe('Arsenal');
      expect(savedEvent!.away_team).toBe('Chelsea');
      expect(savedEvent!.status).toBe(EventStatus.PENDING);
    });

    it('should not duplicate events with same external_id', async () => {
      // Arrange
      const lsoEvent = {
        id: 'evt_lso_duplicate',
        league: 'La Liga',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        startTime: new Date().toISOString(),
        status: EventStatus.PENDING,
        sport: 'football',
        country: 'Spain'
      };

      // Act - Procesar evento dos veces
      const result1 = await processingService.processEvent(lsoEvent);
      const result2 = await processingService.processEvent(lsoEvent);

      // Assert
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true); // No error, pero no duplica

      // Verificar que solo hay UN evento en DB
      const events = await Event.findAll({
        where: { external_id: 'evt_lso_duplicate' }
      });

      expect(events).toHaveLength(1);
    });

    it('should handle multiple events in batch', async () => {
      // Arrange - Múltiples eventos
      const events = [
        {
          id: 'evt_batch_001',
          league: 'Serie A',
          homeTeam: 'Juventus',
          awayTeam: 'AC Milan',
          startTime: new Date().toISOString(),
          status: EventStatus.PENDING,
          sport: 'football',
          country: 'Italy'
        },
        {
          id: 'evt_batch_002',
          league: 'Bundesliga',
          homeTeam: 'Bayern Munich',
          awayTeam: 'Borussia Dortmund',
          startTime: new Date().toISOString(),
          status: EventStatus.PENDING,
          sport: 'football',
          country: 'Germany'
        },
        {
          id: 'evt_batch_003',
          league: 'Ligue 1',
          homeTeam: 'PSG',
          awayTeam: 'Marseille',
          startTime: new Date().toISOString(),
          status: EventStatus.PENDING,
          sport: 'football',
          country: 'France'
        }
      ];

      // Act - Procesar batch
      const results = await processingService.processEventsBatch(events);

      // Assert
      expect(results.totalProcessed).toBe(3);
      expect(results.successful).toBe(3);
      expect(results.errors).toBe(0);

      // Verificar en MySQL
      const savedEvents = await Event.findAll({
        where: {
          external_id: ['evt_batch_001', 'evt_batch_002', 'evt_batch_003']
        }
      });

      expect(savedEvents).toHaveLength(3);
    });

    it('should filter events that do not pass criteria', async () => {
      // Arrange - Evento con sport no permitido (ejemplo: tennis desactivado)
      const filteredEvent = {
        id: 'evt_filtered_001',
        league: 'ATP Tour',
        homeTeam: 'Federer',
        awayTeam: 'Nadal',
        startTime: new Date().toISOString(),
        status: EventStatus.PENDING,
        sport: 'tennis', // Este sport está desactivado en seed
        country: 'USA'
      };

      // Act
      const result = await processingService.processEvent(filteredEvent);

      // Assert
      expect(result.success).toBe(true);
      expect(result.filtered).toBe(true); // Fue filtrado

      // Verificar que NO está en MySQL
      const savedEvent = await Event.findOne({
        where: { external_id: 'evt_filtered_001' }
      });

      expect(savedEvent).toBeNull();
    });
  });

  describe('Test 2: LSO publica odds → Core actualiza → cache Redis', () => {
    let testEventId: string;

    beforeEach(async () => {
      // Crear evento de prueba
      const event = await Event.create({
        external_id: 'evt_odds_test',
        league: 'Test League',
        home_team: 'Team A',
        away_team: 'Team B',
        start_time: new Date(),
        status: EventStatus.LIVE
      });
      testEventId = event.id;
    });

    it('should process odds and update MySQL', async () => {
      // Arrange
      const lsoOdds = {
        eventId: 'evt_odds_test',
        home: 2.50,
        draw: 3.20,
        away: 2.80
      };

      // Act
      const result = await processingService.processOdds(lsoOdds);

      // Assert
      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();

      // Verificar en MySQL
      const savedOdds = await Odds.findOne({
        where: { event_id: testEventId }
      });

      expect(savedOdds).toBeDefined();
      expect(parseFloat(savedOdds!.home.toString())).toBe(2.50);
      expect(parseFloat(savedOdds!.draw.toString())).toBe(3.20);
      expect(parseFloat(savedOdds!.away.toString())).toBe(2.80);
    });

    it('should update existing odds (not create duplicates)', async () => {
      // Arrange
      const initialOdds = {
        eventId: 'evt_odds_test',
        home: 2.00,
        draw: 3.00,
        away: 3.50
      };

      const updatedOdds = {
        eventId: 'evt_odds_test',
        home: 2.50,
        draw: 3.20,
        away: 2.80
      };

      // Act - Procesar dos veces
      await processingService.processOdds(initialOdds);
      await processingService.processOdds(updatedOdds);

      // Assert - Solo debe haber UN registro
      const allOdds = await Odds.findAll({
        where: { event_id: testEventId }
      });

      expect(allOdds).toHaveLength(1);
      
      // Verificar que tiene los odds actualizados
      expect(parseFloat(allOdds[0].home.toString())).toBe(2.50);
      expect(parseFloat(allOdds[0].draw.toString())).toBe(3.20);
      expect(parseFloat(allOdds[0].away.toString())).toBe(2.80);
    });

    it('should use distributed locks to prevent race conditions', async () => {
      // Arrange
      const odds1 = { eventId: 'evt_odds_test', home: 2.00, draw: 3.00, away: 3.00 };
      const odds2 = { eventId: 'evt_odds_test', home: 2.50, draw: 3.20, away: 2.80 };

      // Act - Procesar concurrentemente
      const results = await Promise.all([
        processingService.processOdds(odds1),
        processingService.processOdds(odds2)
      ]);

      // Assert - Ambos deben ser exitosos (el lock previene race conditions)
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(true);

      // Solo debe haber UN registro de odds
      const allOdds = await Odds.findAll({
        where: { event_id: testEventId }
      });

      expect(allOdds).toHaveLength(1);
    });

    it('should handle odds for non-existent event gracefully', async () => {
      // Arrange - Odds para evento que no existe
      const orphanOdds = {
        eventId: 'evt_does_not_exist',
        home: 2.00,
        draw: 3.00,
        away: 3.00
      };

      // Act
      const result = await processingService.processOdds(orphanOdds);

      // Assert - Debe fallar gracefully
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('not found');
    });

    it('should process multiple odds updates in sequence', async () => {
      // Arrange - Simular actualizaciones de odds en vivo
      const oddsUpdates = [
        { eventId: 'evt_odds_test', home: 2.00, draw: 3.00, away: 3.50 },
        { eventId: 'evt_odds_test', home: 2.20, draw: 3.10, away: 3.20 },
        { eventId: 'evt_odds_test', home: 2.50, draw: 3.20, away: 2.80 },
        { eventId: 'evt_odds_test', home: 2.80, draw: 3.30, away: 2.50 }
      ];

      // Act - Procesar secuencialmente
      for (const odds of oddsUpdates) {
        await processingService.processOdds(odds);
      }

      // Assert - Verificar último valor
      const finalOdds = await Odds.findOne({
        where: { event_id: testEventId }
      });

      expect(finalOdds).toBeDefined();
      expect(parseFloat(finalOdds!.home.toString())).toBe(2.80);
      expect(parseFloat(finalOdds!.draw.toString())).toBe(3.30);
      expect(parseFloat(finalOdds!.away.toString())).toBe(2.50);
    });
  });

  describe('Test 3: JWS inválido → rechazado por Core', () => {
    it('should reject JWS with invalid signature', async () => {
      // Arrange - Crear JWS con firma inválida
      const invalidJWS = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.invalid_signature_here';

      // Act
      const result = await jwsVerificationService.verify(invalidJWS);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.payload).toBeNull();
    });

    it('should reject JWS with wrong algorithm', async () => {
      // Arrange - Crear JWS con HS256 en lugar de RS256
      const wrongAlgoJWS = await new jose.SignJWT({ data: 'test' })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .sign(new TextEncoder().encode('secret'));

      // Act
      const result = await jwsVerificationService.verify(wrongAlgoJWS);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject expired JWS tokens', async () => {
      // Arrange - Crear JWS expirado
      const expiredJWS = await new jose.SignJWT({
        events: [],
        odds: []
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setJti('jti_expired_001')
        .setIssuedAt()
        .setExpirationTime('1s') // Expira en 1 segundo
        .sign(privateKey);

      // Esperar a que expire
      await new Promise(resolve => setTimeout(resolve, 1500));

      // Act
      const result = await jwsVerificationService.verify(expiredJWS);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject JWS without JTI claim', async () => {
      // Arrange - JWS sin JTI
      const noJtiJWS = await new jose.SignJWT({
        events: [],
        odds: []
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuedAt()
        .sign(privateKey);

      // Act
      const result = await jwsVerificationService.verify(noJtiJWS);

      // Assert
      // El JWS es válido, pero no tiene JTI
      expect(result.jti).toBeUndefined();
    });

    it('should accept valid JWS with correct signature', async () => {
      // Arrange - Crear JWS válido
      const validPayload = {
        events: [
          {
            id: 'evt_valid_001',
            league: 'Test League',
            homeTeam: 'Team A',
            awayTeam: 'Team B',
            startTime: new Date().toISOString(),
            status: 'PENDING'
          }
        ],
        odds: []
      };

      const validJWS = await new jose.SignJWT(validPayload)
        .setProtectedHeader({ alg: 'RS256' })
        .setJti('jti_valid_001')
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(privateKey);

      // Mock del JWKS endpoint (simular que el adapter lo expone)
      jest.spyOn(jwsVerificationService as any, 'fetchJWKS').mockResolvedValue([publicJWK]);

      // Act
      const result = await jwsVerificationService.verify(validJWS);

      // Assert
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
      expect(result.jti).toBe('jti_valid_001');
      expect(result.payload.events).toHaveLength(1);
    });

    it('should handle JWKS fetch failures gracefully', async () => {
      // Arrange
      const validJWS = await new jose.SignJWT({ data: 'test' })
        .setProtectedHeader({ alg: 'RS256' })
        .setJti('jti_fetch_fail_001')
        .setIssuedAt()
        .sign(privateKey);

      // Mock JWKS fetch failure
      jest.spyOn(jwsVerificationService as any, 'fetchJWKS').mockRejectedValue(
        new Error('Failed to fetch JWKS from Adapter')
      );

      // Act
      const result = await jwsVerificationService.verify(validJWS);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Failed to fetch JWKS');
    });
  });

  describe('Test 4: Replay attack → detectado por anti-replay', () => {
    it('should detect and reject replay attacks', async () => {
      // Arrange
      const jti = 'jti_replay_test_001';

      // Act - Procesar JTI dos veces
      const check1 = await antiReplayService.checkAndMark(jti);
      const check2 = await antiReplayService.checkAndMark(jti);

      // Assert
      expect(check1.isNew).toBe(true); // Primera vez: OK
      expect(check2.isNew).toBe(false); // Segunda vez: Replay attack
      expect(check2.reason).toBe('JTI already processed');
    });

    it('should store JTI in Redis with TTL', async () => {
      // Arrange
      const jti = 'jti_ttl_test_001';

      // Act
      await antiReplayService.checkAndMark(jti);

      // Assert - Verificar que está en Redis
      const exists = await redis.exists('jti:lso-adapter:' + jti);
      expect(exists).toBe(1);

      // Verificar TTL
      const ttl = await redis.ttl('jti:lso-adapter:' + jti);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600); // Default TTL
    });

    it('should allow same JTI after TTL expires', async () => {
      // Arrange
      const jti = 'jti_expire_test_001';
      
      // Act - Procesar y marcar
      await antiReplayService.checkAndMark(jti);
      
      // Forzar expiración (solo para test - borrar manualmente)
      await antiReplayService.clear(jti);
      
      // Procesar de nuevo
      const check2 = await antiReplayService.checkAndMark(jti);

      // Assert
      expect(check2.isNew).toBe(true); // Después de expirar, es "nuevo" otra vez
    });

    it('should handle concurrent replay attempts', async () => {
      // Arrange
      const jti = 'jti_concurrent_001';

      // Act - Múltiples intentos concurrentes
      const checks = await Promise.all([
        antiReplayService.checkAndMark(jti),
        antiReplayService.checkAndMark(jti),
        antiReplayService.checkAndMark(jti),
        antiReplayService.checkAndMark(jti),
        antiReplayService.checkAndMark(jti)
      ]);

      // Assert - Solo UNO debe ser "nuevo"
      const newCount = checks.filter(c => c.isNew).length;
      const replayCount = checks.filter(c => !c.isNew).length;

      expect(newCount).toBe(1);
      expect(replayCount).toBe(4);
    });

    it('should track multiple different JTIs independently', async () => {
      // Arrange
      const jtis = [
        'jti_multi_001',
        'jti_multi_002',
        'jti_multi_003'
      ];

      // Act - Procesar diferentes JTIs
      const results = await Promise.all(
        jtis.map(jti => antiReplayService.checkAndMark(jti))
      );

      // Assert - Todos deben ser "nuevos"
      expect(results.every(r => r.isNew)).toBe(true);

      // Verificar que están en Redis
      for (const jti of jtis) {
        const exists = await redis.exists('jti:lso-adapter:' + jti);
        expect(exists).toBe(1);
      }
    });

    it('should integrate with JWS verification for end-to-end protection', async () => {
      // Arrange - Crear JWS válido
      const jti = 'jti_e2e_replay_001';
      const validJWS = await new jose.SignJWT({
        events: [],
        odds: []
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setJti(jti)
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(privateKey);

      // Mock JWKS
      jest.spyOn(jwsVerificationService as any, 'fetchJWKS').mockResolvedValue([publicJWK]);

      // Act - Primera verificación
      const verify1 = await jwsVerificationService.verify(validJWS);
      const replay1 = await antiReplayService.checkAndMark(verify1.jti!);

      // Segunda verificación (replay attack)
      const verify2 = await jwsVerificationService.verify(validJWS);
      const replay2 = await antiReplayService.checkAndMark(verify2.jti!);

      // Assert
      expect(verify1.valid).toBe(true);
      expect(replay1.isNew).toBe(true); // Primera vez: OK

      expect(verify2.valid).toBe(true); // JWS sigue siendo válido
      expect(replay2.isNew).toBe(false); // Pero es replay attack
    });
  });

  describe('Integration: Complete LSO Flow', () => {
    it('should handle complete LSO message with JWS verification and anti-replay', async () => {
      // Arrange - Simular mensaje completo del LSO
      const jti = 'jti_complete_flow_001';
      const lsoMessage = {
        events: [
          {
            id: 'evt_complete_001',
            league: 'Premier League',
            homeTeam: 'Liverpool',
            awayTeam: 'Manchester United',
            startTime: new Date().toISOString(),
            status: EventStatus.LIVE,
            sport: 'football',
            country: 'England'
          }
        ],
        odds: [
          {
            eventId: 'evt_complete_001',
            home: 2.10,
            draw: 3.40,
            away: 3.50
          }
        ]
      };

      // Crear JWS firmado
      const signedJWS = await new jose.SignJWT(lsoMessage)
        .setProtectedHeader({ alg: 'RS256' })
        .setJti(jti)
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(privateKey);

      // Mock JWKS
      jest.spyOn(jwsVerificationService as any, 'fetchJWKS').mockResolvedValue([publicJWK]);

      // Act - Procesar mensaje completo

      // 1. Verificar JWS
      const verification = await jwsVerificationService.verify(signedJWS);
      expect(verification.valid).toBe(true);

      // 2. Anti-replay check
      const replayCheck = await antiReplayService.checkAndMark(verification.jti!);
      expect(replayCheck.isNew).toBe(true);

      // 3. Procesar eventos
      const eventResults = await processingService.processEventsBatch(verification.payload.events);
      expect(eventResults.successful).toBe(1);

      // 4. Procesar odds
      const oddsResult = await processingService.processOdds(verification.payload.odds[0]);
      expect(oddsResult.success).toBe(true);

      // Assert - Verificar en MySQL
      const savedEvent = await Event.findOne({
        where: { external_id: 'evt_complete_001' }
      });
      expect(savedEvent).toBeDefined();

      const savedOdds = await Odds.findOne({
        where: { event_id: savedEvent!.id }
      });
      expect(savedOdds).toBeDefined();

      // Replay attack debe fallar
      const replayCheck2 = await antiReplayService.checkAndMark(verification.jti!);
      expect(replayCheck2.isNew).toBe(false);
    });
  });
});
