/**
 * Payment Service Client
 * HTTP client to communicate with Payment Service
 * Replaces local payment.adapter.mock.ts
 */

import axios, { AxiosInstance } from 'axios';

interface TokenData {
  token: string;
  cardLast4: string;
  brand: string;
  expiresAt: string;
  createdAt: string;
}

interface GenerateTokenResponse {
  success: boolean;
  token?: string;
  cardLast4?: string;
  brand?: string;
  expiresAt?: string;
  error?: string;
}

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
      timeout: 10000, // 10 seconds
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    console.log(`[PaymentClient] 💳 Initialized with baseURL: ${baseURL}`);
  }
  
  /**
   * Generate payment token from card data
   */
  async generateToken(
    cardNumber: string,
    expiryMonth: number,
    expiryYear: number,
    cvv: string
  ): Promise<TokenData> {
    try {
      const response = await this.client.post<GenerateTokenResponse>('/payment/token', {
        cardNumber,
        expiryMonth,
        expiryYear,
        cvv
      });
      
      if (!response.data.success || !response.data.token) {
        throw new Error(response.data.error || 'Failed to generate token');
      }
      
      console.log(`[PaymentClient] ✅ Token generated: ${response.data.token?.substring(0, 20)}...`);
      
      return {
        token: response.data.token,
        cardLast4: response.data.cardLast4!,
        brand: response.data.brand!,
        expiresAt: response.data.expiresAt!,
        createdAt: new Date().toISOString()
      };
    } catch (error: any) {
      console.error('[PaymentClient] ❌ Token generation error:', error.message);
      
      if (error.response?.data?.error) {
        throw new Error(error.response.data.error);
      }
      
      throw new Error('Payment service unavailable');
    }
  }
  
  /**
   * Process payment charge
   * Note: This is not used by Web API (Core uses it)
   * Kept for consistency
   */
  async charge(userId: string, amount: number, token: string): Promise<ChargeResponse> {
    try {
      const response = await this.client.post<ChargeResponse>('/payment/charge', {
        userId,
        amount,
        token
      });
      
      if (!response.data.success) {
        throw new Error(response.data.error || 'Payment failed');
      }
      
      console.log(`[PaymentClient] ✅ Charge successful: ${response.data.transactionId}`);
      
      return response.data;
    } catch (error: any) {
      console.error('[PaymentClient] ❌ Charge error:', error.message);
      
      if (error.response?.data?.error) {
        throw new Error(error.response.data.error);
      }
      
      throw new Error('Payment service unavailable');
    }
  }
}

export default new PaymentClient();
