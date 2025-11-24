import { sequelize } from '../config/database';
import WalletRepository from '../repositories/WalletRepository';
import EventRepository from '../repositories/EventRepository';
import BetRepository from '../repositories/BetRepository';
import OutboxRepository from '../repositories/OutboxRepository';
import OddsRepository from '../repositories/OddsRepository';
import { BetOption, EventStatus } from '../types';
import { IPlaceBetOutput, BetMapper } from '../types/dtos';
import auditPayloadBuilder from '../builders/auditPayloadBuilder';
import oddsHelper from '../utils/oddsHelper';

/**
 * Service para realizar apuestas
 * Responsabilidad: Orquestar el proceso de creación de apuesta
 */
class PlaceBetService {
  
  async execute(userId: string, eventId: string, option: BetOption, amount: number): Promise<IPlaceBetOutput> {
    // Validaciones de entrada
    this.validateInput(option, amount);
    
    const bet = await sequelize.transaction(async (t) => {
      // 1. Verificar que el evento existe y está en vivo
      const event = await EventRepository.findById(eventId);
      if (!event) {
        throw new Error('Event not found');
      }
      if (event.status !== EventStatus.LIVE) {
        throw new Error('Event is not live. Cannot place bet');
      }
      
      // 2. Obtener odds actuales del evento
      const odds = await OddsRepository.findByEventId(eventId);
      if (!odds) {
        throw new Error('Odds not found for this event');
      }
      const oddValue = oddsHelper.getOddValue(odds, option);
      
      // 3. Verificar que el usuario tiene saldo suficiente
      const wallet = await WalletRepository.findByUserId(userId);
      if (!wallet) {
        throw new Error('Wallet not found');
      }
      if (parseFloat(wallet.balance.toString()) < parseFloat(amount.toString())) {
        throw new Error('Insufficient balance');
      }
      
      // 4. Crear apuesta
      const bet = await BetRepository.create({
        userId,
        eventId,
        option,
        amount,
        oddValue
      }, t);
      
      // 5. Decrementar saldo de wallet
      await WalletRepository.decrementBalance(userId, amount, t);
      
      // 6. Registrar en outbox para auditoría
      const auditPayload = auditPayloadBuilder.buildBetPlacedPayload({
        betId: bet.id,
        userId,
        eventId,
        option,
        amount,
        oddValue,
        potentialWin: parseFloat(bet.potential_win.toString())
      });
      
      await OutboxRepository.create({
        aggregateId: bet.id,
        eventType: 'audit.bet.placed',
        payload: auditPayload
      }, t);
      
      // 7. Registrar notificación en outbox
      await OutboxRepository.create({
        aggregateId: bet.id,
        eventType: 'notification.bet.placed',
        payload: {
          betId: bet.id,
          userId,
          eventName: `${event.home_team} vs ${event.away_team}`,
          option,
          amount,
          oddValue,
          potentialWin: parseFloat(bet.potential_win.toString()),
          timestamp: new Date().toISOString()
        }
      }, t);
      
      return bet;
    });
    
    // Mapear a DTO
    const betDTO = BetMapper.toDTO(bet);
    
    return {
      success: true,
      bet: betDTO,
      message: 'Bet placed successfully'
    };
  }
  
  private validateInput(option: BetOption, amount: number): void {
    if (!Object.values(BetOption).includes(option)) {
      throw new Error(`Invalid bet option. Must be: ${Object.values(BetOption).join(', ')}`);
    }
    
    if (amount <= 0) {
      throw new Error('Bet amount must be greater than 0');
    }
  }
}

// Named export - mejor práctica en TypeScript
export { PlaceBetService };
