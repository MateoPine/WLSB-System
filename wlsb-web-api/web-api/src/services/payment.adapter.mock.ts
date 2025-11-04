/**
 * Payment Adapter Mock
 * Simula un proveedor de pagos externo (ej: Stripe, PayPal)
 * En Sprint 2 Día 8 se reemplazará por integración real
 */

export interface MockPaymentToken {
  token: string;
  cardLast4: string;
  brand: string;
  expiresAt: string;
  createdAt: string;
}

export interface ProcessPaymentRequest {
  token: string;
  amount: number;
  currency: string;
  description: string;
}

export interface ProcessPaymentResponse {
  success: boolean;
  transactionId: string;
  amount: number;
  currency: string;
  status: 'completed' | 'failed' | 'pending';
  timestamp: string;
  failureReason?: string;
}

export class PaymentAdapterMock {
  /**
   * Genera un token de pago mock
   * Simula la tokenización de tarjeta por un proveedor de pagos
   */
  generateMockToken(cardNumber: string, expiryMonth: number, expiryYear: number): MockPaymentToken {
    // Validación básica
    if (!cardNumber || cardNumber.length < 13 || cardNumber.length > 19) {
      throw new Error('Invalid card number');
    }

    if (expiryMonth < 1 || expiryMonth > 12) {
      throw new Error('Invalid expiry month');
    }

    const currentYear = new Date().getFullYear();
    if (expiryYear < currentYear || expiryYear > currentYear + 20) {
      throw new Error('Invalid expiry year');
    }

    const last4 = cardNumber.slice(-4);
    const brand = this.detectCardBrand(cardNumber);
    const token = `tok_mock_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // Token válido por 1 hora

    return {
      token,
      cardLast4: last4,
      brand,
      expiresAt: expiresAt.toISOString(),
      createdAt: new Date().toISOString()
    };
  }

  /**
   * Procesa un pago usando un token mock
   */
  async processPayment(request: ProcessPaymentRequest): Promise<ProcessPaymentResponse> {
    // Simular latencia de red
    await this.sleep(100 + Math.random() * 200);

    // Validaciones
    if (!request.token || !request.token.startsWith('tok_mock_')) {
      return {
        success: false,
        transactionId: '',
        amount: request.amount,
        currency: request.currency,
        status: 'failed',
        timestamp: new Date().toISOString(),
        failureReason: 'Invalid payment token'
      };
    }

    if (request.amount <= 0) {
      return {
        success: false,
        transactionId: '',
        amount: request.amount,
        currency: request.currency,
        status: 'failed',
        timestamp: new Date().toISOString(),
        failureReason: 'Invalid amount'
      };
    }

    // Simular falla aleatoria (5% de probabilidad)
    const shouldFail = Math.random() < 0.05;
    if (shouldFail) {
      return {
        success: false,
        transactionId: `txn_failed_${Date.now()}`,
        amount: request.amount,
        currency: request.currency,
        status: 'failed',
        timestamp: new Date().toISOString(),
        failureReason: 'Insufficient funds or card declined'
      };
    }

    // Pago exitoso
    const transactionId = `txn_mock_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    
    console.log(JSON.stringify({
      type: 'payment',
      action: 'process',
      transactionId,
      amount: request.amount,
      currency: request.currency,
      token: request.token.substring(0, 20) + '...',
      status: 'completed',
      timestamp: new Date().toISOString()
    }));

    return {
      success: true,
      transactionId,
      amount: request.amount,
      currency: request.currency,
      status: 'completed',
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Detecta la marca de tarjeta basándose en el número
   */
  private detectCardBrand(cardNumber: string): string {
    const firstDigit = cardNumber[0];
    const firstTwoDigits = cardNumber.substring(0, 2);

    if (firstDigit === '4') return 'Visa';
    if (firstTwoDigits >= '51' && firstTwoDigits <= '55') return 'Mastercard';
    if (firstTwoDigits === '34' || firstTwoDigits === '37') return 'American Express';
    if (firstTwoDigits === '60' || firstTwoDigits === '65') return 'Discover';
    
    return 'Unknown';
  }

  /**
   * Simula latencia de red
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export default new PaymentAdapterMock();
