import { BetOption } from '../types';

/**
 * Builder para construir payloads de eventos de auditoría
 * Responsabilidad: Construcción de estructuras de datos de auditoría
 * 
 * Patrón: Builder
 * - Separa la construcción de objetos complejos
 * - Facilita la creación de payloads estructurados
 */
class AuditPayloadBuilder {
  
  /**
   * Construye el payload para el evento audit.bet.placed
   */
  buildBetPlacedPayload(data: {
    betId: string;
    userId: string;
    eventId: string;
    option: BetOption;
    amount: number;
    oddValue: number;
    potentialWin: number;
  }) {
    return {
      aggregateId: data.betId,
      eventType: 'bet.placed',
      actor: {
        id: data.userId,
        role: 'bettor'
      },
      payload: {
        betId: data.betId,
        eventId: data.eventId,
        option: data.option,
        amount: data.amount,
        oddValue: data.oddValue,
        potentialWin: data.potentialWin
      },
      source: 'core'
    };
  }

  /**
   * Construye el payload para el evento audit.wallet.loaded
   */
  buildWalletLoadedPayload(data: {
    userId: string;
    amount: number;
    newBalance: number;
    transactionId: string;
  }) {
    return {
      aggregateId: data.userId,
      eventType: 'wallet.loaded',
      actor: {
        id: data.userId,
        role: 'bettor'
      },
      payload: {
        userId: data.userId,
        amount: data.amount,
        newBalance: data.newBalance,
        transactionId: data.transactionId
      },
      source: 'core'
    };
  }

  /**
   * Construye el payload para el evento audit.bet.won
   */
  buildBetWonPayload(data: {
    betId: string;
    userId: string;
    eventId: string;
    option: BetOption;
    amount: number;
    oddValue: number;
    payout: number;
    homeGoals: number;
    awayGoals: number;
    winningOption: BetOption;
  }) {
    return {
      aggregateId: data.betId,
      eventType: 'bet.won',
      actor: {
        id: data.userId,
        role: 'bettor'
      },
      payload: {
        betId: data.betId,
        eventId: data.eventId,
        option: data.option,
        amount: data.amount,
        oddValue: data.oddValue,
        payout: data.payout,
        result: {
          home: data.homeGoals,
          away: data.awayGoals,
          winningOption: data.winningOption
        }
      },
      source: 'core'
    };
  }

  /**
   * Construye el payload para el evento audit.bet.lost
   */
  buildBetLostPayload(data: {
    betId: string;
    userId: string;
    eventId: string;
    option: BetOption;
    amount: number;
    oddValue: number;
    homeGoals: number;
    awayGoals: number;
    winningOption: BetOption;
  }) {
    return {
      aggregateId: data.betId,
      eventType: 'bet.lost',
      actor: {
        id: data.userId,
        role: 'bettor'
      },
      payload: {
        betId: data.betId,
        eventId: data.eventId,
        option: data.option,
        amount: data.amount,
        oddValue: data.oddValue,
        result: {
          home: data.homeGoals,
          away: data.awayGoals,
          winningOption: data.winningOption
        }
      },
      source: 'core'
    };
  }
}

// Named export - mejor práctica en TypeScript
export { AuditPayloadBuilder };

// Instancia única para reutilización (singleton funcional)
export default new AuditPayloadBuilder();
