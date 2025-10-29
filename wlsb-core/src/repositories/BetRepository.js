const { Bet } = require('../models');
const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');

class BetRepository {
  
  async findById(betId) {
    return await Bet.findByPk(betId);
  }
  
  async create(betData, transaction = null) {
    const potentialWin = parseFloat(betData.amount) * parseFloat(betData.oddValue);
    
    return await Bet.create({
      id: uuidv4(),
      user_id: betData.userId,
      event_id: betData.eventId,
      option: betData.option,
      amount: betData.amount,
      odd_value: betData.oddValue,
      potential_win: potentialWin.toFixed(2),
      status: 'pending'
    }, { transaction });
  }
  
  async findByUserId(userId) {
    return await Bet.findAll({
      where: { user_id: userId },
      order: [['placed_at', 'DESC']]
    });
  }
  
  async findByEventId(eventId) {
    return await Bet.findAll({
      where: { event_id: eventId }
    });
  }
  
  async updateStatus(betId, status, transaction = null) {
    await Bet.update(
      { status },
      { 
        where: { id: betId },
        transaction 
      }
    );
    
    return await this.findById(betId);
  }
  
  async findPendingBetsByEvent(eventId) {
    return await Bet.findAll({
      where: {
        event_id: eventId,
        status: 'pending'
      }
    });
  }
  
  async findByDateRange(startDate, endDate) {
    return await Bet.findAll({
      where: {
        placed_at: {
          [Op.between]: [startDate, endDate]
        }
      }
    });
  }
}

module.exports = new BetRepository();