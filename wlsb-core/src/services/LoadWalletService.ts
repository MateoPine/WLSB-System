import { sequelize } from '../config/database';
import WalletRepository from '../repositories/WalletRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import { ILoadWalletOutput } from '../types/dtos';
import auditPayloadBuilder from '../builders/auditPayloadBuilder';

interface PaymentResult {
  success: boolean;
  transactionId?: string;
  error?: string;
}

/**
 * Service para cargar saldo a wallet
 * Responsabilidad: Orquestar el proceso de carga de wallet
 */
class LoadWalletService {
  
  async execute(userId: string, amount: number, paymentToken: string): Promise<ILoadWalletOutput> {
    // Validaciones de entrada
    this.validateInput(amount, paymentToken);
    
    // Procesar pago con proveedor externo
    const paymentResult = await this.mockPaymentCharge(paymentToken, amount);
    if (!paymentResult.success) {
      throw new Error('Payment failed: ' + paymentResult.error);
    }
    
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
  
  // Mock of payment charge
  private async mockPaymentCharge(_token: string, _amount: number): Promise<PaymentResult> {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // 95% success rate
    if (Math.random() < 0.95) {
      return {
        success: true,
        transactionId: `txn_mock_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      };
    } else {
      return {
        success: false,
        error: 'Insufficient funds'
      };
    }
  }
}

// Named export - mejor práctica en TypeScript
export { LoadWalletService };
