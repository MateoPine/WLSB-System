import UserRepository from '../repositories/UserRepository';
import { IGetBalanceOutput } from '../types/dtos';

class GetBalanceService {
  
  async execute(email: string): Promise<IGetBalanceOutput> {
    // Search user by email
    const user = await UserRepository.findByEmail(email);
    
    if (!user) {
      throw new Error('User not found');
    }
    
    if (!user.wallet) {
      throw new Error('Wallet not found for user');
    }
    
    return {
      success: true,
      userId: user.id,
      email: user.email,
      balance: parseFloat(user.wallet.balance.toString())
    };
  }
}

// Named export - mejor práctica en TypeScript
export { GetBalanceService };
