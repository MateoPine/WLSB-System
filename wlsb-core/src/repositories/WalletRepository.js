const { Wallet } = require('../models');

class WalletRepository {
  
  async findById(walletId) {
    return await Wallet.findByPk(walletId);
  }
  
  async findByUserId(userId) {
    return await Wallet.findOne({ where: { user_id: userId } });
  }
  
  async updateBalance(userId, newBalance, transaction = null) {
    const [updated] = await Wallet.update(
      { 
        balance: newBalance,
        updated_at: new Date()
      },
      { 
        where: { user_id: userId },
        transaction 
      }
    );
    
    if (updated === 0) {
      throw new Error('Wallet not found or not updated');
    }
    
    return await this.findByUserId(userId);
  }
  
  async incrementBalance(userId, amount, transaction = null) {
    const wallet = await this.findByUserId(userId);
    
    if (!wallet) {
      throw new Error('Wallet not found');
    }
    
    const newBalance = parseFloat(wallet.balance) + parseFloat(amount);
    
    if (newBalance < 0) {
      throw new Error('Insufficient balance');
    }
    
    return await this.updateBalance(userId, newBalance, transaction);
  }
  
  async decrementBalance(userId, amount, transaction = null) {
    return await this.incrementBalance(userId, -amount, transaction);
  }
}

module.exports = new WalletRepository();