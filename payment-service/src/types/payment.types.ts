export interface TokenData {
  token: string;
  cardLast4: string;
  brand: string;
  expiresAt: string;
  createdAt: string;
}

export interface GenerateTokenRequest {
  cardNumber: string;
  expiryMonth: number;
  expiryYear: number;
  cvv: string;
}

export interface GenerateTokenResponse {
  success: boolean;
  token?: string;
  cardLast4?: string;
  brand?: string;
  expiresAt?: string;
  error?: string;
}

export interface ChargeRequest {
  userId: string;
  amount: number;
  token: string;
}

export interface ChargeResult {
  success: boolean;
  transactionId?: string;
  last4?: string;
  brand?: string;
  error?: string;
}
