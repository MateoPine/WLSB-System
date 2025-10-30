import { BetOption } from '../types';

/**
 * Helper para construir payloads de eventos de auditoría
 * Responsabilidad: Construcción de estructuras de datos de auditoría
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
}

export default new AuditPayloadBuilder();
