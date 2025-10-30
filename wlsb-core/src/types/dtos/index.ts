import { BetOption } from '../enums';
import { IBet } from '../entities';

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
  bet: IBet;
  success: boolean;
  message?: string;
}

/**
 * Input para LoadWallet Use Case
 */
export interface ILoadWalletInput {
  userId: string;
  amount: number;
  transactionId?: string;
}

/**
 * Output de LoadWallet Use Case
 */
export interface ILoadWalletOutput {
  success: boolean;
  transactionId: string;
  newBalance: number;
  message?: string;
}

/**
 * Input para GetBalance Use Case
 */
export interface IGetBalanceInput {
  userId?: string;
  email?: string;
}

/**
 * Output de GetBalance Use Case
 */
export interface IGetBalanceOutput {
  userId: string;
  email: string;
  balance: number;
}

/**
 * Respuesta genérica de éxito
 */
export interface ISuccessResponse<T = any> {
  success: true;
  data: T;
  message?: string;
}

/**
 * Respuesta genérica de error
 */
export interface IErrorResponse {
  success: false;
  error: string;
  code?: string;
  details?: any;
}

/**
 * Union type para respuestas
 */
export type IApiResponse<T = any> = ISuccessResponse<T> | IErrorResponse;
