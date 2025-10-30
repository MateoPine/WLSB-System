import UserRepository from '../repositories/UserRepository';

interface BalanceResult {
  userId: string;
  email: string;
  balance: number;
  updatedAt: Date;
}

class GetBalanceUseCase {
  
  async execute(email: string): Promise<BalanceResult> {
    // Search user by email
    const user = await UserRepository.findByEmail(email);
    
    if (!user) {
      throw new Error('User not found');
    }
    
    if (!user.wallet) {
      throw new Error('Wallet not found for user');
    }
    
    return {
      userId: user.id,
      email: user.email,
      balance: parseFloat(user.wallet.balance.toString()),
      updatedAt: user.wallet.updated_at
    };
  }
}

export default new GetBalanceUseCase();
