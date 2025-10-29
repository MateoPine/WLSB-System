const { sequelize } = require('../../src/config/database');
const UserRepository = require('../../src/repositories/UserRepository');

// Setup completo con timeout
beforeAll(async () => {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
}, 15000); // ← Timeout de 15 segundos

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
      role: 'bettor'
    };
    
    const user = await UserRepository.create(userData);
    
    expect(user).toBeDefined();
    expect(user.email).toBe('test@example.com');
    expect(user.role).toBe('bettor');
    expect(user.wallet).toBeDefined();
    expect(parseFloat(user.wallet.balance)).toBe(0);
  });
  
  test('should find user by email', async () => {
    await UserRepository.create({
      email: 'findme@example.com',
      role: 'bettor'
    });
    
    const found = await UserRepository.findByEmail('findme@example.com');
    
    expect(found).toBeDefined();
    expect(found.email).toBe('findme@example.com');
  });
  
  test('should not create user with duplicate email', async () => {
    await UserRepository.create({
      email: 'duplicate@example.com',
      role: 'bettor'
    });
    
    await expect(
      UserRepository.create({
        email: 'duplicate@example.com',
        role: 'admin'
      })
    ).rejects.toThrow();
  });
  
  test('should create fiscal user', async () => {
    const fiscal = await UserRepository.create({
      email: 'fiscal@example.com',
      role: 'fiscal'
    });
    
    expect(fiscal.role).toBe('fiscal');
  });
});