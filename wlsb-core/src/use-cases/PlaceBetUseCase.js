const { sequelize } = require('../config/database');
const WalletRepository = require('../repositories/WalletRepository');
const EventRepository = require('../repositories/EventRepository');
const BetRepository = require('../repositories/BetRepository');
const OutboxRepository = require('../repositories/OutboxRepository');

class PlaceBetUseCase {
  
  async execute(userId, eventId, option, amount) {
    // Validaciones
    if (!['home', 'draw', 'away'].includes(option)) {
      throw new Error('Invalid bet option. Must be: home, draw, or away');
    }
    
    if (amount <= 0) {
      throw new Error('Bet amount must be greater than 0');
    }
    
    // Transacción
    return await sequelize.transaction(async (t) => {
      // 1. Verificar evento existe y está en vivo
      const event = await EventRepository.findById(eventId);
      
      if (!event) {
        throw new Error('Event not found');
      }
      
      if (event.status !== 'live') {
        throw new Error('Event is not live. Cannot place bet');
      }
      
      // 2. Verificar saldo suficiente
      const wallet = await WalletRepository.findByUserId(userId);
      
      if (!wallet) {
        throw new Error('Wallet not found');
      }
      
      if (parseFloat(wallet.balance) < parseFloat(amount)) {
        throw new Error('Insufficient balance');
      }
      
      // 3. Obtener odd actual (por ahora hardcoded, luego viene de tabla odds)
      const oddValue = this.getCurrentOdd(event, option);
      
      // 4. Crear apuesta
      const bet = await BetRepository.create({
        userId,
        eventId,
        option,
        amount,
        oddValue
      }, t);
      
      // 5. Descontar del wallet
      await WalletRepository.decrementBalance(userId, amount, t);
      
      // 6. Registrar en outbox para auditoría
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
  
  // Helper temporal: obtener odd actual (hardcoded)
  getCurrentOdd(event, option) {
    // TODO: Obtener de tabla odds cuando esté implementada
    const mockOdds = {
      home: 2.50,
      draw: 3.20,
      away: 2.80
    };
    
    return mockOdds[option] || 1.00;
  }
}

module.exports = new PlaceBetUseCase();