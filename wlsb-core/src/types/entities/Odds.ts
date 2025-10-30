/**
 * Interfaz de dominio para Odds (cuotas)
 */
export interface IOdds {
  id: string;
  event_id: string;
  home: number;
  draw: number;
  away: number;
  updated_at: Date;
}

/**
 * Datos para crear odds
 */
export interface ICreateOdds {
  id?: string;
  event_id: string;
  home: number;
  draw: number;
  away: number;
}

/**
 * Datos para actualizar odds
 */
export interface IUpdateOdds {
  home?: number;
  draw?: number;
  away?: number;
}
