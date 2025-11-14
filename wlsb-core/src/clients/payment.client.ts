/**
 * Payment Service Client (Core)
 * HTTP client to communicate with Payment Service
 * Replaces MockPaymentAdapter
 */

import axios, { AxiosInstance } from 'axios';

interface ChargeResponse {
  success: boolean;
  transactionId?: string;
  last4?: string;
  brand?: string;
  error?: string;
}

class PaymentClient {
  private client: AxiosInstance;
  
  constructor() {
    const baseURL = process.env.PAYMENT_SERVICE_URL || 'http://payment-service:3005';
    
    this.client = axios.create({
      baseURL,
      timeout: 15000, // 15 seconds (includes mock delay)
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    console.log(`[PaymentClient] 💳 Initialized with baseURL: ${baseURL}`);
  }
  
  /**
   * Process payment charge
   */
  async charge(userId: string, amount: number, token: string): Promise<{
    success: boolean;
    transactionId: string;
    last4: string;
    brand: string;
  }> {
    try {
      console.log(`[PaymentClient] 💳 Requesting charge for user ${userId}: $${amount}`);
      
      const response = await this.client.post<ChargeResponse>('/payment/charge', {
        userId,
        amount,
        token
      });
      
      if (!response.data.success || !response.data.transactionId) {
        throw new Error(response.data.error || 'Payment failed');
      }
      
      console.log(`[PaymentClient] ✅ Charge successful: ${response.data.transactionId}`);
      
      return {
        success: true,
        transactionId: response.data.transactionId,
        last4: response.data.last4 || '0000',
        brand: response.data.brand || 'Unknown'
      };
    } catch (error: any) {
      console.error('[PaymentClient] ❌ Charge error:', error.message);
      
      if (error.response?.data?.error) {
        throw new Error(error.response.data.error);
      }
      
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Payment service unavailable');
      }
      
      throw new Error(error.message || 'Payment processing failed');
    }
  }
}

export default new PaymentClient();
