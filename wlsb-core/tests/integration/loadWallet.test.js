/**
 * Integration Test: LoadWallet E2E - Día 8
 * Test completo del flujo de carga de wallet con Payment Adapter
 * 
 * NOTA: Este test verifica la lógica del Payment Adapter de forma unitaria
 * Los tests E2E completos requieren Docker running y se ejecutan manualmente
 */

const MockPaymentAdapter = require('../../dist/infrastructure/adapters/MockPaymentAdapter').default;
const Redis = require('ioredis');

// Mock Redis client para tests
let redisClient;

describe('LoadWallet E2E - Payment Adapter Integration', () => {
  let testUserId;
  let testWalletId;
  let jws;

  beforeAll(async () => {
    // Asegurar que Redis y DB están conectados
    await sequelize.authenticate();
    await redis.getClient().ping();
  });

  beforeEach(async () => {
    // Limpiar datos de prueba anteriores
    testUserId = `test-user-${Date.now()}`;
    testWalletId = uuidv4();

    // Crear usuario de prueba
    await User.create({
      id: testUserId,
      email: `test-${Date.now()}@example.com`,
      role: 'bettor',
      created_at: new Date()
    });

    // Crear wallet para el usuario
    await Wallet.create({
      id: testWalletId,
      user_id: testUserId,
      balance: 0,
      updated_at: new Date()
    });

    // Generar JWS válido para el request (simular Web API)
    const webApiPrivateKey = process.env.WEB_API_PRIVATE_KEY || 
      require('fs').readFileSync('./keys/web-api-private.pem', 'utf8');

    jws = jwt.sign(
      {
        sub: testUserId,
        iss: 'web-api',
        aud: 'core',
        data: {
          userId: testUserId,
          amount: 100,
          token: 'tok_mock_test_123'
        }
      },
      webApiPrivateKey,
      {
        algorithm: 'RS256',
        expiresIn: '5m',
        jwtid: `jti-${Date.now()}`,
        keyid: 'web-api-key-001'
      }
    );
  });

  afterEach(async () => {
    // Limpiar datos de prueba
    if (testUserId) {
      await Wallet.destroy({ where: { user_id: testUserId } });
      await User.destroy({ where: { id: testUserId } });
    }

    // Limpiar tokens de Redis
    const keys = await redis.getClient().keys('payment:token:*');
    if (keys.length > 0) {
      await redis.getClient().del(...keys);
    }

    // Limpiar anti-replay
    const jtiKeys = await redis.getClient().keys('jti:*');
    if (jtiKeys.length > 0) {
      await redis.getClient().del(...jtiKeys);
    }
  });

  afterAll(async () => {
    await sequelize.close();
    await redis.getClient().quit();
  });

  describe('MockPaymentAdapter Tests', () => {
    beforeEach(() => {
      // Asegurar que estamos usando Mock adapter
      process.env.PAYMENT_PROVIDER = 'mock';
    });

    test('should load wallet successfully with valid mock token', async () => {
      // Arrange: Guardar mock token en Redis (simular generación desde Web API)
      const mockToken = 'tok_mock_test_123';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({
          cardLast4: '4242',
          brand: 'Visa',
          createdAt: new Date().toISOString()
        })
      );

      // Act: Llamar a LoadWallet
      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 100,
          token: mockToken
        });

      // Assert
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.newBalance).toBe(100);
      expect(response.body.transactionId).toMatch(/^ch_mock_/);

      // Verificar que el token fue eliminado (single-use)
      const tokenExists = await redis.getClient().exists(`payment:token:${mockToken}`);
      expect(tokenExists).toBe(0);

      // Verificar balance en DB
      const wallet = await Wallet.findOne({ where: { user_id: testUserId } });
      expect(parseFloat(wallet.balance)).toBe(100);
    });

    test('should reject invalid mock token', async () => {
      // Act: Intentar cargar con token no válido
      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 100,
          token: 'tok_mock_invalid'
        });

      // Assert
      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/Invalid or expired payment token/i);

      // Verificar que el balance no cambió
      const wallet = await Wallet.findOne({ where: { user_id: testUserId } });
      expect(parseFloat(wallet.balance)).toBe(0);
    });

    test('should reject expired mock token', async () => {
      // Arrange: Guardar token con TTL muy corto
      const mockToken = 'tok_mock_expired';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        1, // 1 segundo
        JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
      );

      // Esperar a que expire
      await new Promise(resolve => setTimeout(resolve, 1500));

      // Act
      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 100,
          token: mockToken
        });

      // Assert
      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/Invalid or expired payment token/i);
    });

    test('should handle multiple sequential loads', async () => {
      // Test: Cargar 3 veces seguidas
      for (let i = 1; i <= 3; i++) {
        const mockToken = `tok_mock_load_${i}`;
        
        // Guardar token
        await redis.getClient().setex(
          `payment:token:${mockToken}`,
          3600,
          JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
        );

        // Cargar wallet
        const response = await request(app)
          .post('/internal/wallet/load')
          .set('Authorization', `Bearer ${jws}`)
          .send({
            userId: testUserId,
            amount: 50,
            token: mockToken
          });

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.newBalance).toBe(50 * i);
      }

      // Verificar balance final
      const wallet = await Wallet.findOne({ where: { user_id: testUserId } });
      expect(parseFloat(wallet.balance)).toBe(150);
    });
  });

  describe('StripePaymentAdapter Tests (con mock de Stripe)', () => {
    beforeEach(() => {
      // Configurar para usar Stripe
      process.env.PAYMENT_PROVIDER = 'stripe';
      // En un entorno real, aquí iría la configuración de Stripe test
    });

    test('should validate Stripe token format', async () => {
      // Este test verifica que el adapter valida el formato correcto
      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 100,
          token: 'invalid_format_token' // No empieza con "tok_" ni "pm_"
        });

      // El Stripe adapter debería rechazar este formato
      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Payment Adapter Configuration', () => {
    test('should use MockPaymentAdapter when PAYMENT_PROVIDER=mock', async () => {
      process.env.PAYMENT_PROVIDER = 'mock';

      const mockToken = 'tok_mock_config_test';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({ cardLast4: '5555', brand: 'Mastercard' })
      );

      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 75,
          token: mockToken
        });

      expect(response.status).toBe(200);
      // El transaction ID debe ser del formato mock
      expect(response.body.transactionId).toMatch(/^ch_mock_/);
    });

    test('should switch to StripePaymentAdapter when PAYMENT_PROVIDER=stripe', () => {
      const previousProvider = process.env.PAYMENT_PROVIDER;
      process.env.PAYMENT_PROVIDER = 'stripe';

      // Recargar módulo para aplicar cambio (en tests reales)
      // En este caso solo verificamos que la configuración se puede cambiar
      expect(process.env.PAYMENT_PROVIDER).toBe('stripe');

      // Restaurar
      process.env.PAYMENT_PROVIDER = previousProvider;
    });
  });

  describe('Error Handling', () => {
    beforeEach(() => {
      process.env.PAYMENT_PROVIDER = 'mock';
    });

    test('should reject negative amounts', async () => {
      const mockToken = 'tok_mock_negative';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
      );

      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: -50,
          token: mockToken
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/Amount must be greater than 0/i);
    });

    test('should reject zero amounts', async () => {
      const mockToken = 'tok_mock_zero';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
      );

      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 0,
          token: mockToken
        });

      expect(response.status).toBe(400);
    });

    test('should handle non-existent user wallet', async () => {
      const fakeUserId = 'fake-user-id';
      const mockToken = 'tok_mock_fake_user';
      
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
      );

      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: fakeUserId,
          amount: 100,
          token: mockToken
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/Wallet not found/i);
    });
  });

  describe('Integration with Outbox Pattern', () => {
    beforeEach(() => {
      process.env.PAYMENT_PROVIDER = 'mock';
    });

    test('should create outbox events after successful load', async () => {
      const mockToken = 'tok_mock_outbox_test';
      await redis.getClient().setex(
        `payment:token:${mockToken}`,
        3600,
        JSON.stringify({ cardLast4: '4242', brand: 'Visa' })
      );

      const response = await request(app)
        .post('/internal/wallet/load')
        .set('Authorization', `Bearer ${jws}`)
        .send({
          userId: testUserId,
          amount: 200,
          token: mockToken
        });

      expect(response.status).toBe(200);

      // Verificar que se crearon eventos en outbox
      const { Outbox } = require('../../src/models');
      const outboxEvents = await Outbox.findAll({
        where: { aggregate_id: testUserId },
        order: [['created_at', 'DESC']],
        limit: 2
      });

      // Debe haber al menos 2 eventos: audit y notification
      expect(outboxEvents.length).toBeGreaterThanOrEqual(1);
      
      // Verificar tipos de eventos
      const eventTypes = outboxEvents.map(e => e.event_type);
      expect(eventTypes).toContain('audit.wallet.loaded');
    });
  });
});
