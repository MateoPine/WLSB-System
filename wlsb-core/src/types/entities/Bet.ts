import { BetOption } from '../enums';

/**
 * Interfaz de dominio para Apuesta
 */
export interface IBet {
  id: string;
  user_id: string;
  event_id: string;
  option: BetOption;
  amount: number;
  odd_value: number;
  potential_win: number;
  created_at: Date;
}

/**
 * Datos para crear una apuesta
 */
export interface ICreateBet {
  id?: string;
  user_id?: string;
  userId?: string; // Alias para compatibilidad
  event_id?: string;
  eventId?: string; // Alias para compatibilidad
  option: BetOption;
  amount: number;
  odd_value?: number;
  oddValue?: number; // Alias para compatibilidad
}

/**
 * Resultado de una apuesta colocada
 */
export interface IBetResult {
  bet: IBet;
  remainingBalance: number;
}
