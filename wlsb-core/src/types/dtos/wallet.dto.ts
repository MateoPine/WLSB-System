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
  success: boolean;
  userId: string;
  email: string;
  balance: number;
}
