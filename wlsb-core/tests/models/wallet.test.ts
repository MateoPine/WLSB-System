import { sequelize } from '../../src/config/database';
import UserRepository from '../../src/repositories/UserRepository';
import WalletRepository from '../../src/repositories/WalletRepository';
import User from '../../src/models/User';
import { UserRole } from '../../src/types';

beforeAll(async () => {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
}, 15000);

afterAll(async () => {
  try {
    await sequelize.close();
  } catch (error) {
    console.error('Test teardown failed:', error);
  }
});

describe('Wallet Model', () => {
  let testUser: User;
  
  beforeEach(async () => {
    const uniqueEmail = `test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}@example.com`;
    testUser = await UserRepository.create({
      email: uniqueEmail,
      role: UserRole.BETTOR
    });
    
    expect(testUser).toBeDefined();
    expect(testUser.wallet).toBeDefined();
  });
  
  test('should find wallet by user id', async () => {
    const wallet = await WalletRepository.findByUserId(testUser.id);
    
    expect(wallet).toBeDefined();
    expect(wallet!.user_id).toBe(testUser.id);
    expect(parseFloat(wallet!.balance.toString())).toBe(0);
  });
  
  test('should increment wallet balance', async () => {
    const updatedWallet = await WalletRepository.incrementBalance(testUser.id, 100);
    
    expect(updatedWallet).toBeDefined();
    expect(parseFloat(updatedWallet.balance.toString())).toBe(100);
  });
  
  test('should decrement wallet balance', async () => {
    await WalletRepository.incrementBalance(testUser.id, 100);
    const updatedWallet = await WalletRepository.decrementBalance(testUser.id, 30);
    
    expect(parseFloat(updatedWallet.balance.toString())).toBe(70);
  });
  
  test('should throw error on insufficient balance', async () => {
    await WalletRepository.incrementBalance(testUser.id, 50);
    
    await expect(
      WalletRepository.decrementBalance(testUser.id, 100)
    ).rejects.toThrow('Insufficient balance');
  });
  
  test('should update balance multiple times', async () => {
    await WalletRepository.incrementBalance(testUser.id, 100);
    await WalletRepository.incrementBalance(testUser.id, 50);
    await WalletRepository.decrementBalance(testUser.id, 20);
    
    const wallet = await WalletRepository.findByUserId(testUser.id);
    expect(parseFloat(wallet!.balance.toString())).toBe(130);
  });
});
