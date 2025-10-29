const UserRepository = require('../repositories/UserRepository');

class GetBalanceUseCase {
  
  async execute(email) {
    // Buscar usuario por email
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
      balance: parseFloat(user.wallet.balance),
      updatedAt: user.wallet.updated_at
    };
  }
}

module.exports = new GetBalanceUseCase();