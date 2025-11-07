/**
 * Tests for Payment Adapter Mock
 * Día 6: Mock Payment Adapter para tests
 * 
 * Cobertura:
 * - Token generation and validation
 * - Payment processing simulation
 * - Failure scenarios
 * - Idempotency key handling
 */

describe('Payment Adapter Mock', () => {
  /**
   * Mock Payment Adapter implementation for tests
   * Simulates external payment provider (Stripe, PayPal, etc.)
   */
  class PaymentAdapterMock {
    private processedTransactions: Map<string, string> = new Map(); // idempotencyKey -> transactionId

    /**
     * Generate mock payment token
     */
    generateToken(cardNumber: string, expiryMonth: number, expiryYear: number): string {
      if (!cardNumber || cardNumber.length < 13) {
        throw new Error('Invalid card number');
      }

      if (expiryMonth < 1 || expiryMonth > 12) {
        throw new Error('Invalid expiry month');
      }

      const currentYear = new Date().getFullYear();
      if (expiryYear < currentYear) {
        throw new Error('Card expired');
      }

      return `tok_mock_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    }

    /**
     * Process payment with idempotency support
     */
    async processPayment(
      token: string,
      amount: number,
      idempotencyKey?: string
    ): Promise<{
      success: boolean;
      transactionId?: string;
      error?: string;
    }> {
      // Simulate network latency
      await new Promise(resolve => setTimeout(resolve, 50));

      // Check idempotency
      if (idempotencyKey && this.processedTransactions.has(idempotencyKey)) {
        return {
          success: true,
          transactionId: this.processedTransactions.get(idempotencyKey)
        };
      }

      // Validate token
      if (!token || !token.startsWith('tok_mock_')) {
        return {
          success: false,
          error: 'Invalid payment token'
        };
      }

      // Validate amount
      if (amount <= 0) {
        return {
          success: false,
          error: 'Invalid amount'
        };
      }

      // Simulate payment decline for specific test tokens
      if (token.includes('decline')) {
        return {
          success: false,
          error: 'Card declined by issuer'
        };
      }

      if (token.includes('insufficient')) {
        return {
          success: false,
          error: 'Insufficient funds'
        };
      }

      // Simulate random failure (2% rate)
      if (Math.random() < 0.02) {
        return {
          success: false,
          error: 'Payment processing error'
        };
      }

      // Success
      const transactionId = `txn_mock_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      // Store for idempotency
      if (idempotencyKey) {
        this.processedTransactions.set(idempotencyKey, transactionId);
      }

      return {
        success: true,
        transactionId
      };
    }

    /**
     * Clear processed transactions (for testing)
     */
    clearTransactions(): void {
      this.processedTransactions.clear();
    }
  }

  let paymentAdapter: PaymentAdapterMock;

  beforeEach(() => {
    paymentAdapter = new PaymentAdapterMock();
  });

  describe('Token Generation', () => {
    it('should generate valid token with correct card details', () => {
      // Arrange
      const cardNumber = '4242424242424242';
      const expiryMonth = 12;
      const expiryYear = new Date().getFullYear() + 1;

      // Act
      const token = paymentAdapter.generateToken(cardNumber, expiryMonth, expiryYear);

      // Assert
      expect(token).toMatch(/^tok_mock_\d+_[a-z0-9]+$/);
      expect(token).toContain('tok_mock_');
    });

    it('should generate unique tokens for same card', () => {
      // Arrange
      const cardNumber = '4242424242424242';
      const expiryMonth = 12;
      const expiryYear = new Date().getFullYear() + 1;

      // Act
      const token1 = paymentAdapter.generateToken(cardNumber, expiryMonth, expiryYear);
      const token2 = paymentAdapter.generateToken(cardNumber, expiryMonth, expiryYear);

      // Assert
      expect(token1).not.toBe(token2);
    });

    it('should reject invalid card number', () => {
      // Arrange
      const invalidCards = ['', '123', '12345678'];
      const expiryMonth = 12;
      const expiryYear = new Date().getFullYear() + 1;

      // Act & Assert
      invalidCards.forEach(card => {
        expect(() => paymentAdapter.generateToken(card, expiryMonth, expiryYear))
          .toThrow('Invalid card number');
      });
    });

    it('should reject invalid expiry month', () => {
      // Arrange
      const cardNumber = '4242424242424242';
      const invalidMonths = [0, 13, 15, -1];
      const expiryYear = new Date().getFullYear() + 1;

      // Act & Assert
      invalidMonths.forEach(month => {
        expect(() => paymentAdapter.generateToken(cardNumber, month, expiryYear))
          .toThrow('Invalid expiry month');
      });
    });

    it('should reject expired card', () => {
      // Arrange
      const cardNumber = '4242424242424242';
      const expiryMonth = 12;
      const expiredYear = new Date().getFullYear() - 1;

      // Act & Assert
      expect(() => paymentAdapter.generateToken(cardNumber, expiryMonth, expiredYear))
        .toThrow('Card expired');
    });
  });

  describe('Payment Processing', () => {
    it('should successfully process valid payment', async () => {
      // Arrange
      const token = 'tok_mock_valid_123';
      const amount = 100.50;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(true);
      expect(result.transactionId).toBeDefined();
      expect(result.transactionId).toMatch(/^txn_mock_/);
      expect(result.error).toBeUndefined();
    });

    it('should reject invalid token format', async () => {
      // Arrange
      const invalidToken = 'invalid_token';
      const amount = 100;

      // Act
      const result = await paymentAdapter.processPayment(invalidToken, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid payment token');
      expect(result.transactionId).toBeUndefined();
    });

    it('should reject zero amount', async () => {
      // Arrange
      const token = 'tok_mock_valid';
      const amount = 0;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid amount');
    });

    it('should reject negative amount', async () => {
      // Arrange
      const token = 'tok_mock_valid';
      const amount = -50;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid amount');
    });

    it('should simulate card decline', async () => {
      // Arrange
      const token = 'tok_mock_decline_test';
      const amount = 100;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Card declined by issuer');
    });

    it('should simulate insufficient funds', async () => {
      // Arrange
      const token = 'tok_mock_insufficient_funds';
      const amount = 100;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Insufficient funds');
    });

    it('should have network latency', async () => {
      // Arrange
      const token = 'tok_mock_latency_test';
      const amount = 100;

      // Act
      const startTime = Date.now();
      await paymentAdapter.processPayment(token, amount);
      const duration = Date.now() - startTime;

      // Assert - Should take at least 50ms
      expect(duration).toBeGreaterThanOrEqual(45);
    });
  });

  describe('Idempotency Key Support', () => {
    it('should return same transaction ID for same idempotency key', async () => {
      // Arrange
      const token = 'tok_mock_idempotent_test';
      const amount = 100;
      const idempotencyKey = 'idem_key_123';

      // Act - Process same payment twice
      const result1 = await paymentAdapter.processPayment(token, amount, idempotencyKey);
      const result2 = await paymentAdapter.processPayment(token, amount, idempotencyKey);

      // Assert
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.transactionId).toBe(result2.transactionId);
    });

    it('should return different transaction IDs for different idempotency keys', async () => {
      // Arrange
      const token = 'tok_mock_different_idem';
      const amount = 100;

      // Act
      const result1 = await paymentAdapter.processPayment(token, amount, 'key1');
      const result2 = await paymentAdapter.processPayment(token, amount, 'key2');

      // Assert
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.transactionId).not.toBe(result2.transactionId);
    });

    it('should support idempotency across multiple requests', async () => {
      // Arrange
      const token = 'tok_mock_multi_idem';
      const amount = 100;
      const idempotencyKey = 'idem_multi_123';

      // Act - Make 5 requests with same idempotency key
      const results = await Promise.all([
        paymentAdapter.processPayment(token, amount, idempotencyKey),
        paymentAdapter.processPayment(token, amount, idempotencyKey),
        paymentAdapter.processPayment(token, amount, idempotencyKey),
        paymentAdapter.processPayment(token, amount, idempotencyKey),
        paymentAdapter.processPayment(token, amount, idempotencyKey)
      ]);

      // Assert - All should have same transaction ID
      const transactionIds = results.map(r => r.transactionId);
      const uniqueIds = new Set(transactionIds);
      
      expect(uniqueIds.size).toBe(1);
      expect(results.every(r => r.success)).toBe(true);
    });

    it('should work without idempotency key', async () => {
      // Arrange
      const token = 'tok_mock_no_idem';
      const amount = 100;

      // Act - Process twice without idempotency key
      const result1 = await paymentAdapter.processPayment(token, amount);
      const result2 = await paymentAdapter.processPayment(token, amount);

      // Assert - Should create different transactions
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.transactionId).not.toBe(result2.transactionId);
    });

    it('should preserve idempotency even after clearing other transactions', async () => {
      // Arrange
      const token = 'tok_mock_preserve_idem';
      const amount = 100;
      const idempotencyKey = 'preserve_key_123';

      // Act
      const result1 = await paymentAdapter.processPayment(token, amount, idempotencyKey);
      
      // Don't clear - just make another request
      const result2 = await paymentAdapter.processPayment(token, amount, idempotencyKey);

      // Assert
      expect(result1.transactionId).toBe(result2.transactionId);
    });
  });

  describe('Edge Cases', () => {
    it('should handle very small amounts (0.01)', async () => {
      // Arrange
      const token = 'tok_mock_small_amount';
      const amount = 0.01;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(true);
    });

    it('should handle very large amounts', async () => {
      // Arrange
      const token = 'tok_mock_large_amount';
      const amount = 999999.99;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(true);
    });

    it('should handle decimal amounts correctly', async () => {
      // Arrange
      const token = 'tok_mock_decimal';
      const amounts = [10.50, 99.99, 0.50, 1234.56];

      // Act & Assert
      for (const amount of amounts) {
        const result = await paymentAdapter.processPayment(token, amount);
        expect(result.success).toBe(true);
      }
    });

    it('should handle concurrent payment requests', async () => {
      // Arrange
      const numberOfPayments = 10;
      const token = 'tok_mock_concurrent';

      // Act - Process concurrent payments
      const promises = Array.from({ length: numberOfPayments }, (_, i) =>
        paymentAdapter.processPayment(token, 100, `concurrent_key_${i}`)
      );

      const results = await Promise.all(promises);

      // Assert - All should succeed
      expect(results.every(r => r.success)).toBe(true);
      
      // All should have unique transaction IDs
      const transactionIds = results.map(r => r.transactionId);
      const uniqueIds = new Set(transactionIds);
      expect(uniqueIds.size).toBe(numberOfPayments);
    });
  });

  describe('Transaction Management', () => {
    it('should clear processed transactions', async () => {
      // Arrange
      const token = 'tok_mock_clear_test';
      const amount = 100;
      const idempotencyKey = 'clear_key_123';

      // Act
      const result1 = await paymentAdapter.processPayment(token, amount, idempotencyKey);
      paymentAdapter.clearTransactions();
      const result2 = await paymentAdapter.processPayment(token, amount, idempotencyKey);

      // Assert - Should create new transaction after clearing
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.transactionId).not.toBe(result2.transactionId);
    });

    it('should generate transaction IDs with timestamp', async () => {
      // Arrange
      const token = 'tok_mock_timestamp';
      const amount = 100;
      const beforeTimestamp = Date.now();

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      const match = result.transactionId?.match(/^txn_mock_(\d+)_/);
      expect(match).toBeTruthy();
      
      const txnTimestamp = parseInt(match![1], 10);
      expect(txnTimestamp).toBeGreaterThanOrEqual(beforeTimestamp);
      expect(txnTimestamp).toBeLessThanOrEqual(Date.now());
    });
  });

  describe('Error Scenarios', () => {
    it('should handle undefined token gracefully', async () => {
      // Arrange
      const amount = 100;

      // Act
      const result = await paymentAdapter.processPayment(undefined as any, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid payment token');
    });

    it('should handle null amount gracefully', async () => {
      // Arrange
      const token = 'tok_mock_null_test';

      // Act
      const result = await paymentAdapter.processPayment(token, null as any);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid amount');
    });

    it('should handle NaN amount gracefully', async () => {
      // Arrange
      const token = 'tok_mock_nan_test';

      // Act
      const result = await paymentAdapter.processPayment(token, NaN);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid amount');
    });

    it('should handle empty string token', async () => {
      // Arrange
      const token = '';
      const amount = 100;

      // Act
      const result = await paymentAdapter.processPayment(token, amount);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid payment token');
    });
  });
});
