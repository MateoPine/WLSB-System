import Odds from '../models/Odds';
import { BetOption } from '../types';

/**
 * Helper para operaciones relacionadas con odds
 * Responsabilidad: Lógica de dominio de odds
 */
class OddsHelper {
  
  /**
   * Obtiene el valor de odd según la opción seleccionada
   */
  getOddValue(odds: Odds, option: BetOption): number {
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

export default new OddsHelper();
