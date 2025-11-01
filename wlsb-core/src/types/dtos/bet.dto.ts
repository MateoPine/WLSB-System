import { BetOption } from '../enums';
import Bet from '../../models/Bet';

/**
 * DTOs y Mapper para Apuestas
 * 
 * Nota: El mapper está aquí (en lugar de carpeta separada) porque:
 * - Es una transformación simple 1:1
 * - Mantiene todo relacionado con BetDTO en un solo lugar
 * - No justifica un archivo separado por complejidad
 */

/**
 * DTO para representar una apuesta (no expone entidad interna)
 */
export interface BetDTO {
  id: string;
  eventId: string;
  option: BetOption;
  amount: number;
  oddValue: number;
  potentialWin: number;
  status: 'pending' | 'won' | 'lost';
  placedAt: Date;
}

/**
 * Input para PlaceBet Use Case
 */
export interface IPlaceBetInput {
  userId: string;
  eventId: string;
  option: BetOption;
  amount: number;
}

/**
 * Output de PlaceBet Use Case
 */
export interface IPlaceBetOutput {
  success: boolean;
  bet: BetDTO;
  message?: string;
}

/**
 * Mapper para convertir Bet entity a BetDTO
 * Responsabilidad: Transformación simple de datos
 */
export class BetMapper {
  static toDTO(bet: Bet): BetDTO {
    return {
      id: bet.id,
      eventId: bet.event_id,
      option: bet.option,
      amount: parseFloat(bet.amount.toString()),
      oddValue: parseFloat(bet.odd_value.toString()),
      potentialWin: parseFloat(bet.potential_win.toString()),
      status: bet.status,
      placedAt: bet.placed_at
    };
  }
}
