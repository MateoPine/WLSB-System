const { Odds } = require('../models');
const { v4: uuidv4 } = require('uuid');

class OddsRepository {
  
  async findByEventId(eventId) {
    return await Odds.findOne({ where: { event_id: eventId } });
  }
  
  async create(oddsData, transaction = null) {
    return await Odds.create({
      id: uuidv4(),
      event_id: oddsData.eventId,
      home: oddsData.home,
      draw: oddsData.draw,
      away: oddsData.away,
      version: 1
    }, { transaction });
  }
  
  async update(eventId, newOdds, transaction = null) {
    const currentOdds = await this.findByEventId(eventId);
    
    if (!currentOdds) {
      throw new Error('Odds not found for this event');
    }
    
    // Optimistic locking: incrementar version
    const [updated] = await Odds.update(
      {
        home: newOdds.home,
        draw: newOdds.draw,
        away: newOdds.away,
        version: currentOdds.version + 1,
        updated_at: new Date()
      },
      {
        where: {
          event_id: eventId,
          version: currentOdds.version // Solo actualiza si la version coincide
        },
        transaction
      }
    );
    
    if (updated === 0) {
      throw new Error('Stale data: odds were modified by another process');
    }
    
    return await this.findByEventId(eventId);
  }
  
  async upsert(eventId, oddsData, transaction = null) {
    const existing = await this.findByEventId(eventId);
    
    if (existing) {
      return await this.update(eventId, oddsData, transaction);
    } else {
      return await this.create({ eventId, ...oddsData }, transaction);
    }
  }
}

module.exports = new OddsRepository();