/**
 * Tipos para Bets (Apuestas)
 */

export interface PlaceBetRequest {
  eventId: string;
  option: 'home' | 'draw' | 'away';
  amount: number;
}

export interface PlaceBetResponse {
  success: boolean;
  bet?: {
    betId: string;
    userId: string;
    eventId: string;
    option: string;
    amount: number;
    potentialWin: number;
    oddValue: number;
    placedAt: string;
  };
  error?: string;
  message?: string;
}

/**
 * Tipos para Wallet
 */

export interface LoadWalletRequest {
  amount: number;
  paymentToken: string;
}

export interface LoadWalletResponse {
  success: boolean;
  newBalance?: number;
  transaction?: {
    transactionId: string;
    amount: number;
    timestamp: string;
  };
  error?: string;
  message?: string;
}

export interface WalletBalanceResponse {
  success: boolean;
  balance?: number;
  email?: string;
  error?: string;
  message?: string;
}
