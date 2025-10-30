import { sequelize } from '../config/database';
import WalletRepository from '../repositories/WalletRepository';
import OutboxRepository from '../repositories/OutboxRepository';

interface PaymentResult {
  success: boolean;
  transactionId?: string;
  error?: string;
}

interface LoadWalletResult {
  success: boolean;
  transactionId: string;
  newBalance: number;
}

class LoadWalletUseCase {
  
  async execute(userId: string, amount: number, paymentToken: string): Promise<LoadWalletResult> {
    if (amount <= 0) {
      throw new Error('Amount must be greater than 0');
    }
    
    if (!paymentToken || !paymentToken.startsWith('tok_')) {
      throw new Error('Invalid payment token');
    }
    
    // TODO: Integrate with Payment Adapter when ready
    // For now simulate a successful payment
    const paymentResult = await this.mockPaymentCharge(paymentToken, amount);
    
    if (!paymentResult.success) {
      throw new Error('Payment failed: ' + paymentResult.error);
    }
    
    return await sequelize.transaction(async (t) => {
      // 1. Increase wallet balance
      const wallet = await WalletRepository.incrementBalance(userId, amount, t);
        
      // 2. Register in outbox for auditing
      await OutboxRepository.create({
        aggregateId: userId,
        eventType: 'audit.wallet.loaded',
        payload: {
          aggregateId: userId,
          eventType: 'wallet.loaded',
          actor: {
            id: userId,
            role: 'bettor'
          },
          payload: {
            userId,
            amount,
            newBalance: wallet.balance,
            transactionId: paymentResult.transactionId
          },
          source: 'core'
        }
      }, t);
      
      return {
        success: true,
        transactionId: paymentResult.transactionId!,
        newBalance: parseFloat(wallet.balance.toString())
      };
    });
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

export default new LoadWalletUseCase();
