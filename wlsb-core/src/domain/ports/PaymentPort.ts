/**
 * Payment Port (Hexagonal Architecture)
 * Interface para procesamiento de pagos
 * 
 * Implementaciones:
 * - StripePaymentAdapter (producción)
 * - MockPaymentAdapter (desarrollo/testing)
 */

export interface PaymentResult {
  success: boolean;
  transactionId: string;
  last4?: string;
  brand?: string;
}

export interface PaymentPort {
  /**
   * Procesa un cargo de pago usando un token
   * @param userId - ID del usuario
   * @param amount - Monto en dólares (ej: 50.00)
   * @param token - Token de pago (ej: tok_visa)
   * @returns Resultado del pago con transactionId
   */
  charge(userId: string, amount: number, token: string): Promise<PaymentResult>;
}
