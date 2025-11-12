/**
 * Dev Routes
 * Endpoints para desarrollo y testing
 * NO deben estar disponibles en producción
 */

import { Router, Request, Response } from 'express';
import paymentAdapter from '../services/payment.adapter.mock';
import redisClient from '../config/redis';

const router = Router();

/**
 * POST /dev/payment/mock-token
 * Genera un token de pago mock para testing
 */
router.post('/dev/payment/mock-token', async (req: Request, res: Response) => {
  try {
    // Solo permitir en desarrollo
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        error: 'Dev endpoints not available in production',
        timestamp: new Date().toISOString()
      });
    }

    const { cardNumber, expiryMonth, expiryYear } = req.body;

    // Validaciones
    if (!cardNumber) {
      return res.status(400).json({
        success: false,
        error: 'Missing required field',
        message: 'cardNumber is required',
        timestamp: new Date().toISOString()
      });
    }

    if (!expiryMonth || !expiryYear) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields',
        message: 'expiryMonth and expiryYear are required',
        timestamp: new Date().toISOString()
      });
    }

    // Validar tipos
    if (typeof cardNumber !== 'string' || 
        typeof expiryMonth !== 'number' || 
        typeof expiryYear !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'Invalid field types',
        message: 'cardNumber must be string, expiryMonth and expiryYear must be numbers',
        timestamp: new Date().toISOString()
      });
    }

    // Generar token
    try {
      const token = paymentAdapter.generateMockToken(cardNumber, expiryMonth, expiryYear);

      // Guardar token en Redis para validación en el Core (Sprint 2 Día 8)
      const redisKey = `payment:token:${token.token}`;
      const tokenData = JSON.stringify({
        cardLast4: token.cardLast4,
        brand: token.brand,
        createdAt: token.createdAt,
        expiresAt: token.expiresAt
      });
      
      // TTL: 1 hora (3600 segundos)
      const redis = redisClient.getClient();
      await redis.setex(redisKey, 3600, tokenData);

      console.log(JSON.stringify({
        type: 'dev',
        action: 'generate_payment_token',
        cardLast4: token.cardLast4,
        brand: token.brand,
        redisKey,
        requestId: (req as any).requestId,
        timestamp: new Date().toISOString()
      }));

      return res.status(200).json({
        success: true,
        token: token.token,
        cardLast4: token.cardLast4,
        brand: token.brand,
        expiresAt: token.expiresAt,
        message: 'Mock payment token generated successfully (for testing only)',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      return res.status(400).json({
        success: false,
        error: 'Token generation failed',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    console.error('Error in /dev/payment/mock-token:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /dev/info
 * Información sobre endpoints de desarrollo disponibles
 */
router.get('/dev/info', (_req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({
      success: false,
      error: 'Dev endpoints not available in production'
    });
  }

  return res.status(200).json({
    success: true,
    endpoints: [
      {
        method: 'POST',
        path: '/dev/payment/mock-token',
        description: 'Generate a mock payment token for testing',
        body: {
          cardNumber: 'string (13-19 digits)',
          expiryMonth: 'number (1-12)',
          expiryYear: 'number (current year + 0-20)'
        },
        example: {
          cardNumber: '4532015112830366',
          expiryMonth: 12,
          expiryYear: 2026
        }
      }
    ],
    message: 'Dev endpoints are for testing only. Do not use in production.'
  });
});

export default router;
