const { sequelize } = require('../config/database');
const WalletRepository = require('../repositories/WalletRepository');
const OutboxRepository = require('../repositories/OutboxRepository');

class LoadWalletUseCase {
  
  async execute(userId, amount, paymentToken) {
    // Validaciones
    if (amount <= 0) {
      throw new Error('Amount must be greater than 0');
    }
    
    if (!paymentToken || !paymentToken.startsWith('tok_')) {
      throw new Error('Invalid payment token');
    }
    
    // TODO: Integrar con Payment Adapter cuando esté listo
    // Por ahora simulamos pago exitoso
    const paymentResult = await this.mockPaymentCharge(paymentToken, amount);
    
    if (!paymentResult.success) {
      throw new Error('Payment failed: ' + paymentResult.error);
    }
    
    // Transacción
    return await sequelize.transaction(async (t) => {
      // 1. Incrementar balance
      const wallet = await WalletRepository.incrementBalance(userId, amount, t);
      
      // 2. Registrar en outbox para auditoría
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
        transactionId: paymentResult.transactionId,
        newBalance: parseFloat(wallet.balance)
      };
    });
  }
  
  // Mock de Payment Gateway (temporal)
  async mockPaymentCharge(token, amount) {
    // Simular delay de procesamiento
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // 95% de éxito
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

module.exports = new LoadWalletUseCase();