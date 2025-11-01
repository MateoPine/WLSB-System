import Odds from '../models/Odds';
import { BetOption } from '../types';

/**
 * Utilidades para operaciones relacionadas con odds
 * Responsabilidad: Lógica de dominio de odds (funciones puras)
 * 
 * Patrón: Utility/Helper
 * - Funciones reutilizables sin estado
 * - Lógica de negocio específica del dominio
 */
class OddsHelper {
  
  /**
   * Obtiene el valor de odd según la opción seleccionada
   * @param odds - Objeto de odds con valores home/draw/away
   * @param option - Opción de apuesta seleccionada
   * @returns Valor decimal del odd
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
        throw new Error(`Invalid option: ${option}`);
    }
  }
}

// Named export - mejor práctica en TypeScript
export { OddsHelper };

// Instancia única para reutilización (singleton funcional)
export default new OddsHelper();
