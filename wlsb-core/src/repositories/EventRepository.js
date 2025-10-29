const { Event } = require('../models');
const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');

class EventRepository {
  
  async findAll() {
    return await Event.findAll({
      order: [['start_time', 'ASC']]
    });
  }
  
  async findById(eventId) {
    return await Event.findByPk(eventId);
  }
  
  async findByExternalId(externalId) {
    return await Event.findOne({ where: { external_id: externalId } });
  }
  
  async create(eventData, transaction = null) {
    return await Event.create({
      id: uuidv4(),
      external_id: eventData.externalId,
      home_team: eventData.homeTeam,
      away_team: eventData.awayTeam,
      league: eventData.league,
      status: eventData.status || 'upcoming',
      start_time: eventData.startTime
    }, { transaction });
  }
  
  async update(eventId, updates, transaction = null) {
    await Event.update(updates, {
      where: { id: eventId },
      transaction
    });
    
    return await this.findById(eventId);
  }
  
  async findByStatus(status) {
    return await Event.findAll({
      where: { status },
      order: [['start_time', 'ASC']]
    });
  }
  
  async findLiveEvents() {
    return await this.findByStatus('live');
  }
  
  async findUpcomingEvents() {
    return await Event.findAll({
      where: {
        status: 'upcoming',
        start_time: {
          [Op.gte]: new Date()
        }
      },
      order: [['start_time', 'ASC']]
    });
  }
  
  async setResult(eventId, homeGoals, awayGoals, transaction = null) {
    return await this.update(eventId, {
      result_home: homeGoals,
      result_away: awayGoals,
      status: 'finished'
    }, transaction);
  }
}

module.exports = new EventRepository();