import { Transaction } from 'sequelize';
import { User, Wallet } from '../models';
import { UserRole } from '../types';
import { v4 as uuidv4 } from 'uuid';

interface CreateUserData {
  email: string;
  externalId?: string;
  role?: UserRole;
  password?: string;
}

interface UpdateUserData {
  email?: string;
  external_id?: string;
  role?: UserRole;
}

class UserRepository {
  
  async findById(userId: string): Promise<User | null> {
    return await User.findByPk(userId, {
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
  
  async findByEmail(email: string): Promise<User | null> {
    return await User.findOne({ 
      where: { email },
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
  
  async findByExternalId(externalId: string): Promise<User | null> {
    return await User.findOne({ where: { external_id: externalId } });
  }
  
  async create(userData: CreateUserData, transaction: Transaction | null = null): Promise<User> {
    const userId = uuidv4();
    
    await User.create({
      id: userId,
      email: userData.email,
      external_id: userData.externalId || null,
      password: userData.password || null,
      role: userData.role || UserRole.BETTOR,
      created_at: new Date()
    }, { transaction: transaction || undefined });
    
    // Create wallet automatically
    await Wallet.create({
      id: uuidv4(),
      user_id: userId,
      balance: 0.00,
      updated_at: new Date()
    }, { transaction: transaction || undefined });
    
    const createdUser = await this.findById(userId);
    if (!createdUser) {
      throw new Error('User not found after creation');
    }
    return createdUser;
  }
  
  async update(userId: string, updates: UpdateUserData, transaction: Transaction | null = null): Promise<User | null> {
    await User.update(updates, {
      where: { id: userId },
      transaction: transaction || undefined
    });
    
    return await this.findById(userId);
  }
  
  async findAll(filters: any = {}): Promise<User[]> {
    return await User.findAll({
      where: filters,
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
}

export default new UserRepository();
