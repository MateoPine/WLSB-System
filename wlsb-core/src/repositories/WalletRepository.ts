import { Transaction } from 'sequelize';
import { Wallet } from '../models';

class WalletRepository {
  
  async findById(walletId: string): Promise<Wallet | null> {
    return await Wallet.findByPk(walletId);
  }
  
  async findByUserId(userId: string): Promise<Wallet | null> {
    return await Wallet.findOne({ where: { user_id: userId } });
  }
  
  async updateBalance(userId: string, newBalance: number, transaction: Transaction | null = null): Promise<Wallet> {
    const [updated] = await Wallet.update(
      { 
        balance: newBalance,
        updated_at: new Date()
      },
      { 
        where: { user_id: userId },
        transaction: transaction || undefined
      }
    );
    
    if (updated === 0) {
      throw new Error('Wallet not found or not updated');
    }
    
    const wallet = await this.findByUserId(userId);
    if (!wallet) {
      throw new Error('Wallet not found after update');
    }
    return wallet;
  }
  
  async incrementBalance(userId: string, amount: number, transaction: Transaction | null = null): Promise<Wallet> {
    const wallet = await this.findByUserId(userId);
    
    if (!wallet) {
      throw new Error('Wallet not found');
    }
    
    const newBalance = parseFloat(wallet.balance.toString()) + parseFloat(amount.toString());
    
    if (newBalance < 0) {
      throw new Error('Insufficient balance');
    }
    
    return await this.updateBalance(userId, newBalance, transaction);
  }
  
  async decrementBalance(userId: string, amount: number, transaction: Transaction | null = null): Promise<Wallet> {
    return await this.incrementBalance(userId, -amount, transaction);
  }
}

export default new WalletRepository();
