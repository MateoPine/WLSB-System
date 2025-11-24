import { Transaction } from 'sequelize';
import { Bet } from '../models';
import { BetOption } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { Op } from 'sequelize';

interface CreateBetData {
  userId: string;
  eventId: string;
  option: BetOption;
  amount: number;
  oddValue: number;
}

class BetRepository {
  
  async findById(betId: string): Promise<Bet | null> {
    return await Bet.findByPk(betId);
  }
  
  async create(betData: CreateBetData, transaction: Transaction | null = null): Promise<Bet> {
    const potentialWin = parseFloat(betData.amount.toString()) * parseFloat(betData.oddValue.toString());
    
    return await Bet.create({
      id: uuidv4(),
      user_id: betData.userId,
      event_id: betData.eventId,
      option: betData.option,
      amount: betData.amount,
      odd_value: betData.oddValue,
      potential_win: parseFloat(potentialWin.toFixed(2)),
      status: 'pending',
      placed_at: new Date()
    }, { transaction: transaction || undefined });
  }
  
  async findByUserId(userId: string): Promise<Bet[]> {
    return await Bet.findAll({
      where: { user_id: userId },
      order: [['placed_at', 'DESC']]
    });
  }
  
  async findByEventId(eventId: string): Promise<Bet[]> {
    return await Bet.findAll({
      where: { event_id: eventId }
    });
  }
  
  async updateStatus(betId: string, status: 'pending' | 'won' | 'lost', transaction: Transaction | null = null): Promise<Bet | null> {
    await Bet.update(
      { status },
      { 
        where: { id: betId },
        transaction: transaction || undefined
      }
    );
    
    return await this.findById(betId);
  }
  
  async findPendingBetsByEvent(eventId: string): Promise<Bet[]> {
    return await Bet.findAll({
      where: {
        event_id: eventId,
        status: 'pending'
      }
    });
  }
  
  async findByDateRange(startDate: Date, endDate: Date): Promise<Bet[]> {
    return await Bet.findAll({
      where: {
        placed_at: {
          [Op.between]: [startDate, endDate]
        }
      }
    });
  }
}

export default new BetRepository();
