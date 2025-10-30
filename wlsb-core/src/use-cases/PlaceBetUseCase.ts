import { sequelize } from '../config/database';
import WalletRepository from '../repositories/WalletRepository';
import EventRepository from '../repositories/EventRepository';
import BetRepository from '../repositories/BetRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import OddsRepository from '../repositories/OddsRepository';
import Odds from '../models/Odds';
import Bet from '../models/Bet';
import { BetOption, EventStatus } from '../types';

class PlaceBetUseCase {
  
  async execute(userId: string, eventId: string, option: BetOption, amount: number): Promise<Bet> {
    if (!Object.values(BetOption).includes(option)) {
      throw new Error(`Invalid bet option. Must be: ${Object.values(BetOption).join(', ')}`);
    }
    
    if (amount <= 0) {
      throw new Error('Bet amount must be greater than 0');
    }
    
    return await sequelize.transaction(async (t) => {
      // 1. Verify the event exists and is live
      const event = await EventRepository.findById(eventId);
      
      if (!event) {
        throw new Error('Event not found');
      }
      
      if (event.status !== EventStatus.LIVE) {
        throw new Error('Event is not live. Cannot place bet');
      }
      
      // 2. Obtain current odds for the event
      const odds = await OddsRepository.findByEventId(eventId);
      
      if (!odds) {
        throw new Error('Odds not found for this event');
      }
      
      const oddValue = this.getOddValue(odds, option);
      
      // 3. Verify user has sufficient balance
      const wallet = await WalletRepository.findByUserId(userId);
      
      if (!wallet) {
        throw new Error('Wallet not found');
      }
      
      if (parseFloat(wallet.balance.toString()) < parseFloat(amount.toString())) {
        throw new Error('Insufficient balance');
      }
      
      // 4. Create bet
      const bet = await BetRepository.create({
        userId,
        eventId,
        option,
        amount,
        oddValue
      }, t);
      
      // 5. Decrement wallet balance
      await WalletRepository.decrementBalance(userId, amount, t);
      
      // 6. Register in outbox for auditing
      await OutboxRepository.create({
        aggregateId: bet.id,
        eventType: 'audit.bet.placed',
        payload: {
          aggregateId: bet.id,
          eventType: 'bet.placed',
          actor: {
            id: userId,
            role: 'bettor'
          },
          payload: {
            betId: bet.id,
            eventId,
            option,
            amount,
            oddValue,
            potentialWin: bet.potential_win
          },
          source: 'core'
        }
      }, t);
      
      return bet;
    });
  }
  
  private getOddValue(odds: Odds, option: BetOption): number {
    switch (option) {
      case BetOption.HOME:
        return parseFloat(odds.home.toString());
      case BetOption.DRAW:
        return parseFloat(odds.draw.toString());
      case BetOption.AWAY:
        return parseFloat(odds.away.toString());
      default:
        throw new Error('Invalid option');
    }
  }
}

export default new PlaceBetUseCase();
