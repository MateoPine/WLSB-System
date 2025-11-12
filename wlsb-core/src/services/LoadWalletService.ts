import { sequelize } from '../config/database';
import WalletRepository from '../repositories/WalletRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import { ILoadWalletOutput } from '../types/dtos';
import auditPayloadBuilder from '../builders/auditPayloadBuilder';
import { paymentAdapter } from '../config/dependencies';

/**
 * Service para cargar saldo a wallet
 * Responsabilidad: Orquestar el proceso de carga de wallet
 */
class LoadWalletService {
  
  async execute(userId: string, amount: number, paymentToken: string): Promise<ILoadWalletOutput> {
    // Validaciones de entrada
    this.validateInput(amount, paymentToken);
    
    // Procesar pago con el adapter (Stripe o Mock según configuración)
    console.log(`[LoadWallet] Processing payment for user ${userId}, amount: $${amount}`);
    
    const paymentResult = await paymentAdapter.charge(userId, amount, paymentToken);
    
    if (!paymentResult.success) {
      throw new Error('Payment processing failed');
    }
    
    console.log(`[LoadWallet] ✅ Payment successful: ${paymentResult.transactionId}`);
    
    return await sequelize.transaction(async (t) => {
      // 1. Incrementar saldo de wallet
      const wallet = await WalletRepository.incrementBalance(userId, amount, t);
        
      // 2. Registrar en outbox para auditoría
      const auditPayload = auditPayloadBuilder.buildWalletLoadedPayload({
        userId,
        amount,
        newBalance: parseFloat(wallet.balance.toString()),
        transactionId: paymentResult.transactionId!
      });
      
      await OutboxRepository.create({
        aggregateId: userId,
        eventType: 'audit.wallet.loaded',
        payload: auditPayload
      }, t);
      
      // 3. Registrar notificación en outbox
      await OutboxRepository.create({
        aggregateId: userId,
        eventType: 'notification.wallet.loaded',
        payload: {
          userId,
          amount,
          newBalance: parseFloat(wallet.balance.toString()),
          transactionId: paymentResult.transactionId!,
          timestamp: new Date().toISOString()
        }
      }, t);
      
      return {
        success: true,
        transactionId: paymentResult.transactionId!,
        newBalance: parseFloat(wallet.balance.toString())
      };
    });
  }
  
  private validateInput(amount: number, paymentToken: string): void {
    if (amount <= 0) {
      throw new Error('Amount must be greater than 0');
    }
    
    if (!paymentToken || !paymentToken.startsWith('tok_')) {
      throw new Error('Invalid payment token');
    }
  }
}

// Named export - mejor práctica en TypeScript
export { LoadWalletService };
