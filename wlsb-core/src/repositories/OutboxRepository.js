const { Outbox } = require('../models');
const { v4: uuidv4 } = require('uuid');

class OutboxRepository {
  
  async create(outboxData, transaction = null) {
    return await Outbox.create({
      id: uuidv4(),
      aggregate_id: outboxData.aggregateId,
      event_type: outboxData.eventType,
      payload: typeof outboxData.payload === 'string' 
        ? outboxData.payload 
        : JSON.stringify(outboxData.payload)
    }, { transaction });
  }
  
  async findPending(limit = 100) {
    return await Outbox.findAll({
      where: { published_at: null },
      order: [['created_at', 'ASC']],
      limit
    });
  }
  
  async markAsPublished(outboxId, transaction = null) {
    return await Outbox.update(
      { published_at: new Date() },
      { 
        where: { id: outboxId },
        transaction 
      }
    );
  }
  
  async markManyAsPublished(outboxIds, transaction = null) {
    return await Outbox.update(
      { published_at: new Date() },
      { 
        where: { id: outboxIds },
        transaction 
      }
    );
  }
}

module.exports = new OutboxRepository();