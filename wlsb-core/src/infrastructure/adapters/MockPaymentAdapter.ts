/**
 * Mock Payment Adapter
 * Implementación mock del puerto de pagos para desarrollo y testing
 * 
 * Valida tokens generados por el endpoint /dev/payment/mock-token
 * Simula latencia y fallos aleatorios de una pasarela real
 */

import { PaymentPort, PaymentResult } from '../../domain/ports/PaymentPort';
import redis from '../../config/redis';

export class MockPaymentAdapter implements PaymentPort {
  
  async charge(userId: string, amount: number, token: string): Promise<PaymentResult> {
    console.log(`[MockPayment] 💳 Processing charge for user ${userId}: $${amount}`);
    
    // Validar formato de token
    if (!token.startsWith('tok_mock_')) {
      throw new Error('Invalid payment token format (expected tok_mock_...)');
    }
    
    // Validar que el token existe y no ha expirado en Redis
    const tokenData = await redis.get(`payment:token:${token}`);
    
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
    await redis.del(`payment:token:${token}`);
    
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
}
