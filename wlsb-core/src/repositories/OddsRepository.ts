import { Transaction } from 'sequelize';
import { Odds } from '../models';
import { v4 as uuidv4 } from 'uuid';

interface CreateOddsData {
  eventId: string;
  home: number;
  draw: number;
  away: number;
}

interface UpdateOddsData {
  home: number;
  draw: number;
  away: number;
}

class OddsRepository {
  
  async findByEventId(eventId: string): Promise<Odds | null> {
    return await Odds.findOne({ where: { event_id: eventId } });
  }
  
  async findByEventIds(eventIds: string[]): Promise<Odds[]> {
    if (eventIds.length === 0) {
      return [];
    }
    return await Odds.findAll({ 
      where: { 
        event_id: eventIds 
      } 
    });
  }
  
  async create(oddsData: CreateOddsData, transaction: Transaction | null = null): Promise<Odds> {
    return await Odds.create({
      id: uuidv4(),
      event_id: oddsData.eventId,
      home: oddsData.home,
      draw: oddsData.draw,
      away: oddsData.away,
      version: 1,
      updated_at: new Date()
    }, { transaction: transaction || undefined });
  }
  
  async update(eventId: string, newOdds: UpdateOddsData, transaction: Transaction | null = null): Promise<Odds> {
    const currentOdds = await this.findByEventId(eventId);
    
    if (!currentOdds) {
      throw new Error('Odds not found for this event');
    }
    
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
          version: currentOdds.version
        },
        transaction: transaction || undefined
      }
    );
    
    if (updated === 0) {
      throw new Error('Stale data: odds were modified by another process');
    }
    
    const updatedOdds = await this.findByEventId(eventId);
    if (!updatedOdds) {
      throw new Error('Odds not found after update');
    }
    return updatedOdds;
  }
  
  async upsert(eventId: string, oddsData: UpdateOddsData, transaction: Transaction | null = null): Promise<Odds> {
    const existing = await this.findByEventId(eventId);
    
    if (existing) {
      return await this.update(eventId, oddsData, transaction);
    } else {
      return await this.create({ eventId, ...oddsData }, transaction);
    }
  }
}

export default new OddsRepository();
