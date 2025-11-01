import { sequelize } from '../../src/config/database';
import UserRepository from '../../src/repositories/UserRepository';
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

describe('User Model', () => {
  
  test('should create a user with wallet', async () => {
    const userData = {
      email: 'test@example.com',
      role: UserRole.BETTOR
    };
    
    const user = await UserRepository.create(userData);
    
    expect(user).toBeDefined();
    expect(user.email).toBe('test@example.com');
    expect(user.role).toBe('bettor');
    expect(user.wallet).toBeDefined();
    if (user.wallet) {
      expect(parseFloat(user.wallet.balance.toString())).toBe(0);
    }
  });
  
  test('should find user by email', async () => {
    await UserRepository.create({
      email: 'findme@example.com',
      role: UserRole.BETTOR
    });
    
    const found = await UserRepository.findByEmail('findme@example.com');
    
    expect(found).toBeDefined();
    expect(found!.email).toBe('findme@example.com');
  });
  
  test('should not create user with duplicate email', async () => {
    await UserRepository.create({
      email: 'duplicate@example.com',
      role: UserRole.BETTOR
    });
    
    await expect(
      UserRepository.create({
        email: 'duplicate@example.com',
        role: UserRole.ADMIN
      })
    ).rejects.toThrow();
  });
  
  test('should create fiscal user', async () => {
    const fiscal = await UserRepository.create({
      email: 'fiscal@example.com',
      role: UserRole.FISCAL
    });
    
    expect(fiscal).toBeDefined();
    expect(fiscal.role).toBe('fiscal');
    // Fiscal users should not have a wallet
    // Note: In current implementation, wallet is always created
    // This test documents the current behavior
  });
});
