import { Transaction } from 'sequelize';
import { Outbox } from '../models';
import { v4 as uuidv4 } from 'uuid';

interface CreateOutboxData {
  aggregateId: string;
  eventType: string;
  payload: any;
}

class OutboxRepository {
  
  async create(outboxData: CreateOutboxData, transaction: Transaction | null = null): Promise<Outbox> {
    return await Outbox.create({
      id: uuidv4(),
      aggregate_id: outboxData.aggregateId,
      event_type: outboxData.eventType,
      payload: typeof outboxData.payload === 'string' 
        ? outboxData.payload 
        : JSON.stringify(outboxData.payload),
      published_at: null,
      created_at: new Date()
    }, { transaction: transaction || undefined });
  }
  
  async findPending(limit: number = 100): Promise<Outbox[]> {
    return await Outbox.findAll({
      where: { published_at: null },
      order: [['created_at', 'ASC']],
      limit
    });
  }
  
  async markAsPublished(outboxId: string, transaction: Transaction | null = null): Promise<[number]> {
    return await Outbox.update(
      { published_at: new Date() },
      { 
        where: { id: outboxId },
        transaction: transaction || undefined
      }
    );
  }
  
  async markManyAsPublished(outboxIds: string[], transaction: Transaction | null = null): Promise<[number]> {
    return await Outbox.update(
      { published_at: new Date() },
      { 
        where: { id: outboxIds },
        transaction: transaction || undefined
      }
    );
  }
  
  async findPendingByAggregateId(aggregateId: string): Promise<Outbox[]> {
    return await Outbox.findAll({
      where: { 
        aggregate_id: aggregateId,
        published_at: null 
      },
      order: [['created_at', 'ASC']]
    });
  }
}

export default new OutboxRepository();
