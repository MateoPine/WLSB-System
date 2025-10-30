/**
 * Interfaz de dominio para Wallet
 */
export interface IWallet {
  id: string;
  user_id: string;
  balance: number;
  updated_at: Date;
}

/**
 * Datos para crear una wallet
 */
export interface ICreateWallet {
  id?: string;
  user_id: string;
  balance?: number;
}

/**
 * Operaciones de balance
 */
export interface IWalletOperation {
  userId: string;
  amount: number;
  transaction?: any; // Sequelize Transaction
}
