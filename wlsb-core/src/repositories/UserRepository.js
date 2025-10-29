const { User, Wallet } = require('../models');
const { v4: uuidv4 } = require('uuid');

class UserRepository {
  
  async findById(userId) {
    return await User.findByPk(userId, {
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
  
  async findByEmail(email) {
    return await User.findOne({ 
      where: { email },
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
  
  async findByExternalId(externalId) {
    return await User.findOne({ where: { external_id: externalId } });
  }
  
  async create(userData, transaction = null) {
    const userId = uuidv4();
    
    const user = await User.create({
      id: userId,
      email: userData.email,
      external_id: userData.externalId || null,
      role: userData.role || 'bettor'
    }, { transaction });
    
    // Crear wallet automáticamente
    await Wallet.create({
      id: uuidv4(),
      user_id: userId,
      balance: 0.00
    }, { transaction });
    
    return await this.findById(userId);
  }
  
  async update(userId, updates, transaction = null) {
    await User.update(updates, {
      where: { id: userId },
      transaction
    });
    
    return await this.findById(userId);
  }
  
  async findAll(filters = {}) {
    return await User.findAll({
      where: filters,
      include: [{ model: Wallet, as: 'wallet' }]
    });
  }
}

module.exports = new UserRepository();