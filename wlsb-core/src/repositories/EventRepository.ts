import { Transaction, Op } from 'sequelize';
import { Event } from '../models';
import { EventStatus } from '../types';
import { v4 as uuidv4 } from 'uuid';

interface CreateEventData {
  externalId: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  status?: EventStatus;
  startTime: Date;
}

interface UpdateEventData {
  external_id?: string;
  home_team?: string;
  away_team?: string;
  league?: string;
  status?: EventStatus;
  start_time?: Date;
  result_home?: number;
  result_away?: number;
}

class EventRepository {
  
  async findAll(): Promise<Event[]> {
    return await Event.findAll({
      order: [['start_time', 'ASC']]
    });
  }
  
  async findById(eventId: string): Promise<Event | null> {
    return await Event.findByPk(eventId);
  }
  
  async findByExternalId(externalId: string): Promise<Event | null> {
    return await Event.findOne({ where: { external_id: externalId } });
  }
  
  async create(eventData: CreateEventData, transaction: Transaction | null = null): Promise<Event> {
    return await Event.create({
      id: uuidv4(),
      external_id: eventData.externalId,
      home_team: eventData.homeTeam,
      away_team: eventData.awayTeam,
      league: eventData.league,
      status: eventData.status || EventStatus.PENDING,
      start_time: eventData.startTime,
      result_home: null,
      result_away: null,
      created_at: new Date()
    }, { transaction: transaction || undefined });
  }
  
  async update(eventId: string, updates: UpdateEventData, transaction: Transaction | null = null): Promise<Event | null> {
    await Event.update(updates, {
      where: { id: eventId },
      transaction: transaction || undefined
    });
    
    return await this.findById(eventId);
  }
  
  async findByStatus(status: EventStatus): Promise<Event[]> {
    return await Event.findAll({
      where: { status },
      order: [['start_time', 'ASC']]
    });
  }
  
  async findLiveEvents(): Promise<Event[]> {
    return await this.findByStatus(EventStatus.LIVE);
  }
  
  async findUpcoming(): Promise<Event[]> {
    return await Event.findAll({
      where: {
        status: EventStatus.PENDING,
        start_time: {
          [Op.gte]: new Date()
        }
      },
      order: [['start_time', 'ASC']]
    });
  }
  
  async setResult(eventId: string, homeGoals: number, awayGoals: number, transaction: Transaction | null = null): Promise<Event | null> {
    return await this.update(eventId, {
      result_home: homeGoals,
      result_away: awayGoals,
      status: EventStatus.FINISHED
    }, transaction);
  }
}

export default new EventRepository();
