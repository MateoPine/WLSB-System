/**
 * Stripe Payment Adapter
 * Implementación real del puerto de pagos usando Stripe API
 * 
 * Usa Charges API (versión 2023-10-16)
 * Recibe tokens generados por el cliente desde Stripe.js
 */

import Stripe from 'stripe';
import { PaymentPort, PaymentResult } from '../../domain/ports/PaymentPort';

export class StripePaymentAdapter implements PaymentPort {
  private stripe: Stripe;
  
  constructor(secretKey: string) {
    if (!secretKey || !secretKey.startsWith('sk_')) {
      throw new Error('Invalid Stripe secret key format');
    }
    
    this.stripe = new Stripe(secretKey, {
      apiVersion: '2023-10-16', // Versión específica de la arquitectura
      typescript: true,
    });
    
    console.log('[StripeAdapter] ✅ Initialized with API version 2023-10-16');
  }
  
  async charge(userId: string, amount: number, token: string): Promise<PaymentResult> {
    try {
      console.log(`[StripeAdapter] 💳 Processing charge for user ${userId}: $${amount}`);
      
      // Validar token format
      if (!token || !token.startsWith('tok_') && !token.startsWith('pm_')) {
        throw new Error('Invalid Stripe token format');
      }
      
      // Crear cargo con Stripe Charges API
      const charge = await this.stripe.charges.create({
        amount: Math.round(amount * 100), // Convertir a centavos
        currency: 'usd',
        source: token, // Token obtenido por el cliente
        description: `Wallet load for user ${userId}`,
        metadata: { 
          userId,
          service: 'wlsb-core',
          action: 'load_wallet'
        }
      });
      
      console.log(`[StripeAdapter] ✅ Charge created: ${charge.id}, status: ${charge.status}`);
      
      // Verificar status del cargo
      if (charge.status === 'succeeded') {
        return {
          success: true,
          transactionId: charge.id,
          last4: charge.payment_method_details?.card?.last4 || undefined,
          brand: charge.payment_method_details?.card?.brand || undefined
        };
      } else {
        // Cargo no exitoso (pending, failed, etc.)
        return {
          success: false,
          transactionId: charge.id,
          last4: charge.payment_method_details?.card?.last4 || undefined,
          brand: charge.payment_method_details?.card?.brand || undefined
        };
      }
      
    } catch (error: any) {
      console.error('[StripeAdapter] ❌ Charge failed:', error.message);
      
      // Mapear errores de Stripe a mensajes comprensibles
      if (error.type === 'StripeCardError') {
        // Errores de la tarjeta (declined, insufficient funds, etc.)
        throw new Error(`Card declined: ${error.message}`);
      } else if (error.type === 'StripeInvalidRequestError') {
        // Errores de parámetros inválidos
        throw new Error(`Invalid request: ${error.message}`);
      } else if (error.type === 'StripeAPIError') {
        // Errores de la API de Stripe
        throw new Error(`Stripe API error: ${error.message}`);
      } else if (error.type === 'StripeConnectionError') {
        // Errores de conexión
        throw new Error('Payment service temporarily unavailable');
      } else {
        // Otros errores
        throw new Error(`Payment processing failed: ${error.message}`);
      }
    }
  }
}
