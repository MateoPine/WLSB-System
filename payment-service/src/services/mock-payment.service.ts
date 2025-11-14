/**
 * Mock Payment Service
 * Migrated from:
 * - Web API: payment.adapter.mock.ts (token generation)
 * - Core: MockPaymentAdapter.ts (charge processing)
 * 
 * Exposes tokenization and payment processing as HTTP endpoints
 */

import redisClient from '../config/redis';
import { TokenData, ChargeResult } from '../types/payment.types';

class MockPaymentService {
  
  /**
   * Generate mock payment token from card data
   * Migrated from Web API payment.adapter.mock.ts
   */
  async generateMockToken(
    cardNumber: string,
    expiryMonth: number,
    expiryYear: number
  ): Promise<TokenData> {
    // Validación básica
    if (!cardNumber || cardNumber.length < 13 || cardNumber.length > 19) {
      throw new Error('Invalid card number');
    }

    if (expiryMonth < 1 || expiryMonth > 12) {
      throw new Error('Invalid expiry month');
    }

    const currentYear = new Date().getFullYear();
    if (expiryYear < currentYear || expiryYear > currentYear + 20) {
      throw new Error('Invalid expiry year');
    }

    const last4 = cardNumber.slice(-4);
    const brand = this.detectCardBrand(cardNumber);
    const token = `tok_mock_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // Token válido por 1 hora

    const tokenData: TokenData = {
      token,
      cardLast4: last4,
      brand,
      expiresAt: expiresAt.toISOString(),
      createdAt: new Date().toISOString()
    };

    // Store token in Redis with 1 hour TTL
    await redisClient.setex(
      `payment:token:${token}`,
      3600, // 1 hour in seconds
      JSON.stringify({
        last4,
        brand,
        expiresAt: tokenData.expiresAt,
        createdAt: tokenData.createdAt
      })
    );

    console.log(JSON.stringify({
      type: 'payment',
      action: 'tokenGenerated',
      token: token.substring(0, 20) + '...',
      brand,
      last4,
      timestamp: new Date().toISOString()
    }));

    return tokenData;
  }

  /**
   * Process payment charge
   * Migrated from Core MockPaymentAdapter.ts
   */
  async charge(userId: string, amount: number, token: string): Promise<ChargeResult> {
    console.log(`[MockPayment] 💳 Processing charge for user ${userId}: $${amount}`);
    
    // Validar formato de token
    if (!token.startsWith('tok_mock_')) {
      throw new Error('Invalid payment token format (expected tok_mock_...)');
    }
    
    // Validar que el token existe y no ha expirado en Redis
    const tokenData = await redisClient.get(`payment:token:${token}`);
    
    if (!tokenData) {
      throw new Error('Invalid or expired payment token');
    }
    
    let data;
    try {
      data = JSON.parse(tokenData);
    } catch (error) {
      throw new Error('Corrupted payment token data');
    }
    
    // Simular delay de procesamiento de pasarela (100-500ms)
    const delay = Math.random() * 400 + 100;
    await new Promise(resolve => setTimeout(resolve, delay));
    
    console.log(`[MockPayment] ⏱️  Simulated processing delay: ${Math.round(delay)}ms`);
    
    // Simular 5% de rechazos aleatorios (como pasarelas reales)
    if (Math.random() < 0.05) {
      console.warn(`[MockPayment] ⚠️  Simulated payment decline`);
      throw new Error('Payment declined - insufficient funds');
    }
    
    // Token de un solo uso - eliminarlo después de usar
    await redisClient.del(`payment:token:${token}`);
    
    const transactionId = `ch_mock_${Date.now()}_${userId}`;
    
    console.log(`[MockPayment] ✅ Charge successful: ${transactionId}`);
    
    // Éxito
    return {
      success: true,
      transactionId,
      last4: data.last4 || '0000',
      brand: data.brand || 'Unknown'
    };
  }

  /**
   * Detecta la marca de tarjeta basándose en el número
   */
  private detectCardBrand(cardNumber: string): string {
    const firstDigit = cardNumber[0];
    const firstTwoDigits = cardNumber.substring(0, 2);

    if (firstDigit === '4') return 'Visa';
    if (firstTwoDigits >= '51' && firstTwoDigits <= '55') return 'Mastercard';
    if (firstTwoDigits === '34' || firstTwoDigits === '37') return 'American Express';
    if (firstTwoDigits === '60' || firstTwoDigits === '65') return 'Discover';
    
    return 'Unknown';
  }
}

export default new MockPaymentService();
