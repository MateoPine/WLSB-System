/**
 * Dependency Injection Configuration
 * Gestiona la creación e inyección de dependencias según configuración
 * 
 * Payment Adapter: Selecciona entre Stripe (producción) y Mock (desarrollo)
 */

import { PaymentPort } from '../domain/ports/PaymentPort';
import { StripePaymentAdapter } from '../infrastructure/adapters/StripePaymentAdapter';
import { MockPaymentAdapter } from '../infrastructure/adapters/MockPaymentAdapter';

const PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER || 'mock';
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';

/**
 * Factory function para obtener el Payment Adapter según configuración
 */
export function getPaymentAdapter(): PaymentPort {
  const provider = PAYMENT_PROVIDER.toLowerCase();
  
  console.log(`[Dependencies] 🔧 Initializing payment adapter: ${provider}`);
  
  if (provider === 'stripe') {
    if (!STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY environment variable not configured');
    }
    
    console.log('[Dependencies] ✅ Using Stripe Payment Adapter');
    return new StripePaymentAdapter(STRIPE_SECRET_KEY);
  }
  
  console.log('[Dependencies] ✅ Using Mock Payment Adapter');
  return new MockPaymentAdapter();
}

// Singleton instance del payment adapter
// Se crea una sola vez al iniciar la aplicación
let paymentAdapterInstance: PaymentPort | null = null;

export function getPaymentAdapterInstance(): PaymentPort {
  if (!paymentAdapterInstance) {
    paymentAdapterInstance = getPaymentAdapter();
  }
  return paymentAdapterInstance;
}

// Export directo del singleton para imports simples
export const paymentAdapter = getPaymentAdapterInstance();
