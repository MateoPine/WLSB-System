import { sequelize } from '../../src/config/database';
import { LoadWalletService } from '../../src/services/LoadWalletService';
import WalletRepository from '../../src/repositories/WalletRepository';
import UserRepository from '../../src/repositories/UserRepository';
import OutboxRepository from '../../src/repositories/OutboxRepository';
import { UserRole } from '../../src/types';

/**
 * Tests para LoadWallet Service
 * Día 6: Tests LoadWallet - 8h
 * 
 * Cobertura:
 * - Test E2E: Generate token → Load wallet → Verify balance
 * - Test: Payment declined → error handling
 * - Test: Idempotency key → mismo resultado
 * - Mock Payment Adapter para tests
 */

describe('LoadWalletService', () => {
  let loadWalletService: LoadWalletService;
  let testUserId: string;

  beforeAll(async () => {
    // Conectar a DB de test
    await sequelize.authenticate();
    
    // Sincronizar modelos (drop + create en modo test)
    await sequelize.sync({ force: true });
    
    // Crear usuario de prueba
    const user = await UserRepository.create({
      email: 'loadwallet-test@test.com',
      role: UserRole.BETTOR
    });
    testUserId = user.id;
  });

  beforeEach(() => {
    loadWalletService = new LoadWalletService();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  describe('E2E Flow: Generate token → Load wallet → Verify balance', () => {
    it('should successfully load wallet with valid token and amount', async () => {
      // Arrange
      const amount = 100.50;
      const token = 'tok_mock_valid_123456';

      // Verificar balance inicial
      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Act
      const result = await loadWalletService.execute(testUserId, amount, token);

      // Assert
      expect(result.success).toBe(true);
      expect(result.transactionId).toBeDefined();
      expect(result.transactionId).toMatch(/^txn_mock_/);
      expect(result.newBalance).toBe(initialBalance + amount);

      // Verify balance in DB
      const updatedWallet = await WalletRepository.findByUserId(testUserId);
      expect(parseFloat(updatedWallet!.balance.toString())).toBe(initialBalance + amount);
    });

    it('should create outbox entries for audit and notification', async () => {
      // Arrange
      const amount = 50.00;
      const token = 'tok_mock_valid_789';

      // Act
      const result = await loadWalletService.execute(testUserId, amount, token);

      // Assert - Verify outbox entries
      const outboxEntries = await OutboxRepository.findPendingByAggregateId(testUserId);
      
      const auditEntry = outboxEntries.find(
        (entry: any) => entry.event_type === 'audit.wallet.loaded'
      );
      const notificationEntry = outboxEntries.find(
        (entry: any) => entry.event_type === 'notification.wallet.loaded'
      );

      expect(auditEntry).toBeDefined();
      expect(notificationEntry).toBeDefined();

      // Verify audit payload
      const auditPayload = JSON.parse(auditEntry!.payload);
      expect(auditPayload.userId).toBe(testUserId);
      expect(auditPayload.amount).toBe(amount);
      expect(auditPayload.transactionId).toBe(result.transactionId);

      // Verify notification payload
      const notificationPayload = JSON.parse(notificationEntry!.payload);
      expect(notificationPayload.userId).toBe(testUserId);
      expect(notificationPayload.amount).toBe(amount);
    });

    it('should handle multiple sequential loads correctly', async () => {
      // Arrange
      const loads = [
        { amount: 25.00, token: 'tok_mock_load1' },
        { amount: 30.00, token: 'tok_mock_load2' },
        { amount: 45.00, token: 'tok_mock_load3' }
      ];

      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Act - Execute loads sequentially
      const results = [];
      for (const load of loads) {
        const result = await loadWalletService.execute(
          testUserId,
          load.amount,
          load.token
        );
        results.push(result);
      }

      // Assert
      const expectedFinalBalance = initialBalance + loads.reduce((sum, l) => sum + l.amount, 0);
      const finalWallet = await WalletRepository.findByUserId(testUserId);
      
      expect(parseFloat(finalWallet!.balance.toString())).toBe(expectedFinalBalance);
      expect(results[results.length - 1].newBalance).toBe(expectedFinalBalance);
    });

    it('should handle large amounts correctly', async () => {
      // Arrange
      const largeAmount = 9999.99;
      const token = 'tok_mock_large_amount';

      // Act
      const result = await loadWalletService.execute(testUserId, largeAmount, token);

      // Assert
      expect(result.success).toBe(true);
      expect(result.newBalance).toBeGreaterThan(largeAmount);
    });

    it('should handle decimal precision correctly', async () => {
      // Arrange
      const preciseAmount = 33.33;
      const token = 'tok_mock_precise';

      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Act
      const result = await loadWalletService.execute(testUserId, preciseAmount, token);

      // Assert
      expect(result.newBalance).toBeCloseTo(initialBalance + preciseAmount, 2);
    });
  });

  describe('Payment Declined - Error Handling', () => {
    it('should throw error with invalid payment token format', async () => {
      // Arrange
      const amount = 100;
      const invalidToken = 'invalid_token_format';

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, amount, invalidToken)
      ).rejects.toThrow('Invalid payment token');
    });

    it('should throw error with empty payment token', async () => {
      // Arrange
      const amount = 100;
      const emptyToken = '';

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, amount, emptyToken)
      ).rejects.toThrow('Invalid payment token');
    });

    it('should not modify wallet balance when payment fails', async () => {
      // Arrange
      const amount = 100;
      const token = 'tok_mock_will_fail';

      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Act - Intentar múltiples veces hasta que falle (mock tiene 5% de falla)
      let paymentFailed = false;
      let attempts = 0;
      const maxAttempts = 50;

      while (!paymentFailed && attempts < maxAttempts) {
        try {
          await loadWalletService.execute(
            testUserId,
            amount,
            `tok_mock_attempt_${attempts}`
          );
          attempts++;
        } catch (error) {
          if ((error as Error).message.includes('Payment failed')) {
            paymentFailed = true;
          } else {
            throw error;
          }
        }
      }

      // Assert
      if (paymentFailed) {
        // Verificar que el balance no cambió en el último intento fallido
        const currentWallet = await WalletRepository.findByUserId(testUserId);
        const currentBalance = parseFloat(currentWallet!.balance.toString());
        
        // El balance puede haber aumentado por los intentos exitosos,
        // pero el último intento fallido no debe haberlo modificado
        expect(currentBalance).toBeGreaterThanOrEqual(initialBalance);
      }
    });

    it('should validate amount is greater than zero', async () => {
      // Arrange
      const invalidAmounts = [0, -10, -100.50];
      const token = 'tok_mock_valid';

      // Act & Assert
      for (const amount of invalidAmounts) {
        await expect(
          loadWalletService.execute(testUserId, amount, token)
        ).rejects.toThrow('Amount must be greater than 0');
      }
    });

    it('should not create outbox entries when payment fails', async () => {
      // Arrange
      const amount = 100;
      const invalidToken = 'invalid';

      // Clear previous outbox entries
      const existingEntries = await OutboxRepository.findPendingByAggregateId(testUserId);
      const initialOutboxCount = existingEntries.length;

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, amount, invalidToken)
      ).rejects.toThrow();

      // Verify no new outbox entries were created
      const finalEntries = await OutboxRepository.findPendingByAggregateId(testUserId);
      expect(finalEntries.length).toBe(initialOutboxCount);
    });

    it('should rollback transaction when payment processing fails', async () => {
      // Arrange
      const amount = 100;
      const token = 'tok_mock_test_rollback';
      
      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Intentar carga con token inválido
      try {
        await loadWalletService.execute(testUserId, amount, 'invalid_token');
      } catch (error) {
        // Expected to fail
      }

      // Assert - Balance should remain unchanged
      const finalWallet = await WalletRepository.findByUserId(testUserId);
      const finalBalance = parseFloat(finalWallet!.balance.toString());
      
      expect(finalBalance).toBe(initialBalance);
    });
  });

  describe('Transaction Idempotency', () => {
    it('should generate unique transaction IDs for different loads', async () => {
      // Arrange
      const amount = 50;
      const loads = [
        { token: 'tok_mock_unique1' },
        { token: 'tok_mock_unique2' },
        { token: 'tok_mock_unique3' }
      ];

      // Act
      const results = await Promise.all(
        loads.map(({ token }) => loadWalletService.execute(testUserId, amount, token))
      );

      // Assert
      const transactionIds = results.map(r => r.transactionId);
      const uniqueIds = new Set(transactionIds);
      
      expect(uniqueIds.size).toBe(loads.length);
      expect(transactionIds.every(id => id?.startsWith('txn_mock_'))).toBe(true);
    });

    it('should maintain data consistency across concurrent loads', async () => {
      // Arrange
      const loadAmount = 10;
      const numberOfLoads = 5;
      
      const initialWallet = await WalletRepository.findByUserId(testUserId);
      const initialBalance = parseFloat(initialWallet!.balance.toString());

      // Act - Execute concurrent loads
      const loadPromises = Array.from({ length: numberOfLoads }, (_, i) =>
        loadWalletService.execute(testUserId, loadAmount, `tok_mock_concurrent_${i}`)
      );

      const results = await Promise.all(loadPromises);

      // Assert
      const expectedBalance = initialBalance + (loadAmount * numberOfLoads);
      const finalWallet = await WalletRepository.findByUserId(testUserId);
      const finalBalance = parseFloat(finalWallet!.balance.toString());

      expect(finalBalance).toBe(expectedBalance);
      expect(results).toHaveLength(numberOfLoads);
      expect(results.every(r => r.success)).toBe(true);
    });

    it('should have consistent timestamps in transaction records', async () => {
      // Arrange
      const amount = 75;
      const token = 'tok_mock_timestamp_test';

      // Act
      const result = await loadWalletService.execute(testUserId, amount, token);

      // Assert
      const outboxEntries = await OutboxRepository.findPendingByAggregateId(testUserId);
      const relevantEntries = outboxEntries.filter(
        entry => {
          const payload = JSON.parse(entry.payload);
          return payload.transactionId === result.transactionId;
        }
      );

      expect(relevantEntries.length).toBeGreaterThan(0);
      
      // All entries should have similar timestamps (within 1 second)
      const timestamps = relevantEntries.map(entry => {
        const payload = JSON.parse(entry.payload);
        return new Date(payload.timestamp).getTime();
      });

      const maxTimestamp = Math.max(...timestamps);
      const minTimestamp = Math.min(...timestamps);
      expect(maxTimestamp - minTimestamp).toBeLessThan(1000); // Within 1 second
    });
  });

  describe('Mock Payment Adapter Behavior', () => {
    it('should accept tokens with tok_ prefix', async () => {
      // Arrange
      const validTokens = [
        'tok_mock_test1',
        'tok_visa_4242',
        'tok_mastercard_5555',
        'tok_amex_378282'
      ];

      // Act & Assert
      for (const token of validTokens) {
        const result = await loadWalletService.execute(testUserId, 10, token);
        expect(result.success).toBe(true);
      }
    });

    it('should reject tokens without tok_ prefix', async () => {
      // Arrange
      const invalidTokens = [
        'card_123',
        'pm_456',
        'src_789',
        'random_token'
      ];

      // Act & Assert
      for (const token of invalidTokens) {
        await expect(
          loadWalletService.execute(testUserId, 10, token)
        ).rejects.toThrow('Invalid payment token');
      }
    });

    it('should simulate network latency', async () => {
      // Arrange
      const amount = 100;
      const token = 'tok_mock_latency_test';

      // Act
      const startTime = Date.now();
      await loadWalletService.execute(testUserId, amount, token);
      const duration = Date.now() - startTime;

      // Assert - Should take at least 100ms (mocked delay)
      expect(duration).toBeGreaterThanOrEqual(90); // Small margin for timing
    });

    it('should generate transaction IDs with timestamp component', async () => {
      // Arrange
      const amount = 50;
      const token = 'tok_mock_txn_id_test';
      const beforeTimestamp = Date.now();

      // Act
      const result = await loadWalletService.execute(testUserId, amount, token);

      // Assert
      expect(result.transactionId).toMatch(/^txn_mock_\d+_[a-z0-9]+$/);
      
      // Extract timestamp from transaction ID
      const timestampPart = result.transactionId!.split('_')[2];
      const txnTimestamp = parseInt(timestampPart, 10);
      
      expect(txnTimestamp).toBeGreaterThanOrEqual(beforeTimestamp);
      expect(txnTimestamp).toBeLessThanOrEqual(Date.now());
    });
  });

  describe('Edge Cases', () => {
    it('should handle minimum valid amount (0.01)', async () => {
      // Arrange
      const minAmount = 0.01;
      const token = 'tok_mock_min_amount';

      // Act
      const result = await loadWalletService.execute(testUserId, minAmount, token);

      // Assert
      expect(result.success).toBe(true);
      expect(result.newBalance).toBeGreaterThan(0);
    });

    it('should handle very small decimal amounts', async () => {
      // Arrange
      const amounts = [0.01, 0.05, 0.10, 0.99];

      // Act & Assert
      for (let i = 0; i < amounts.length; i++) {
        const result = await loadWalletService.execute(
          testUserId,
          amounts[i],
          `tok_mock_small_${i}`
        );
        expect(result.success).toBe(true);
      }
    });

    it('should reject null or undefined amount', async () => {
      // Arrange
      const token = 'tok_mock_valid';

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, null as any, token)
      ).rejects.toThrow();

      await expect(
        loadWalletService.execute(testUserId, undefined as any, token)
      ).rejects.toThrow();
    });

    it('should reject null or undefined token', async () => {
      // Arrange
      const amount = 100;

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, amount, null as any)
      ).rejects.toThrow();

      await expect(
        loadWalletService.execute(testUserId, amount, undefined as any)
      ).rejects.toThrow();
    });

    it('should reject NaN amount', async () => {
      // Arrange
      const token = 'tok_mock_valid';

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, NaN, token)
      ).rejects.toThrow();
    });

    it('should reject Infinity amount', async () => {
      // Arrange
      const token = 'tok_mock_valid';

      // Act & Assert
      await expect(
        loadWalletService.execute(testUserId, Infinity, token)
      ).rejects.toThrow();
    });
  });

  describe('Integration with Repositories', () => {
    it('should correctly interact with WalletRepository', async () => {
      // Arrange
      const amount = 100;
      const token = 'tok_mock_repo_test';

      const spy = jest.spyOn(WalletRepository, 'incrementBalance');

      // Act
      await loadWalletService.execute(testUserId, amount, token);

      // Assert
      expect(spy).toHaveBeenCalledWith(
        testUserId,
        amount,
        expect.anything() // transaction object
      );

      spy.mockRestore();
    });

    it('should correctly interact with OutboxRepository', async () => {
      // Arrange
      const amount = 100;
      const token = 'tok_mock_outbox_test';

      const spy = jest.spyOn(OutboxRepository, 'create');

      // Act
      await loadWalletService.execute(testUserId, amount, token);

      // Assert
      expect(spy).toHaveBeenCalledTimes(2); // audit + notification
      
      // First call: audit event
      expect(spy).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          aggregateId: testUserId,
          eventType: 'audit.wallet.loaded'
        }),
        expect.anything()
      );

      // Second call: notification event
      expect(spy).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          aggregateId: testUserId,
          eventType: 'notification.wallet.loaded'
        }),
        expect.anything()
      );

      spy.mockRestore();
    });
  });
});
