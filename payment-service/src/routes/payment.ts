import { Router, Request, Response } from 'express';
import mockPaymentService from '../services/mock-payment.service';
import { GenerateTokenRequest, ChargeRequest } from '../types/payment.types';

const router = Router();

/**
 * POST /token
 * Generate payment token from card data
 */
router.post('/token', async (req: Request, res: Response) => {
  try {
    const { cardNumber, expiryMonth, expiryYear, cvv }: GenerateTokenRequest = req.body;

    // Validation
    if (!cardNumber || !expiryMonth || !expiryYear || !cvv) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: cardNumber, expiryMonth, expiryYear, cvv'
      });
    }

    // CVV validation
    if (!/^\d{3,4}$/.test(cvv)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid CVV format (expected 3-4 digits)'
      });
    }

    const tokenData = await mockPaymentService.generateMockToken(
      cardNumber,
      expiryMonth,
      expiryYear
    );

    res.status(200).json({
      success: true,
      ...tokenData
    });
  } catch (error: any) {
    console.error('[PaymentRoute] ❌ Token generation error:', error.message);
    res.status(400).json({
      success: false,
      error: error.message || 'Failed to generate token'
    });
  }
});

/**
 * POST /charge
 * Process payment charge
 */
router.post('/charge', async (req: Request, res: Response) => {
  try {
    const { userId, amount, token }: ChargeRequest = req.body;

    // Validation
    if (!userId || !amount || !token) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: userId, amount, token'
      });
    }

    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid amount (must be a positive number)'
      });
    }

    const result = await mockPaymentService.charge(userId, amount, token);

    res.status(200).json(result);
  } catch (error: any) {
    console.error('[PaymentRoute] ❌ Charge error:', error.message);
    res.status(400).json({
      success: false,
      error: error.message || 'Failed to process charge'
    });
  }
});

/**
 * GET /health
 * Health check endpoint
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const redisClient = require('../config/redis').default;
    
    // Test Redis connection
    await redisClient.ping();
    
    res.status(200).json({
      status: 'healthy',
      service: 'payment-service',
      redis: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    res.status(503).json({
      status: 'unhealthy',
      service: 'payment-service',
      redis: 'disconnected',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
