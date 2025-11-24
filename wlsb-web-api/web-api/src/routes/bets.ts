import { Router, Request, Response } from 'express';
import axios from 'axios';
import { authenticate } from '../middlewares/authenticate';
import { betsRateLimit } from '../middlewares/rateLimit';
import { PlaceBetRequest, PlaceBetResponse } from '../types/bet.types';
import jwsService from '../services/jws.service';

const router = Router();

/**
 * POST /bets
 * Realiza una apuesta en un evento
 * Requiere autenticación y rate limiting
 * Forward al Core API (sin JWS por ahora - se agregará en Sprint 2 Día 6)
 */
router.post('/bets', authenticate, betsRateLimit, async (req: Request, res: Response) => {
  try {
    const { eventId, option, amount } = req.body as PlaceBetRequest;
    const userId = req.user!.userId;

    // Validaciones básicas
    if (!eventId || !option || !amount) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields',
        message: 'eventId, option, and amount are required',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Validar option
    if (!['home', 'draw', 'away'].includes(option)) {
      res.status(400).json({
        success: false,
        error: 'Invalid option',
        message: 'option must be one of: home, draw, away',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Validar amount
    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({
        success: false,
        error: 'Invalid amount',
        message: 'amount must be a positive number',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

    // Firmar request con JWS (Sprint 2 Día 6)
    const jws = jwsService.signRequestToCore(
      { userId, eventId, option, amount },
      userId
    );

    console.log(JSON.stringify({
      type: 'bet',
      action: 'forward_to_core',
      userId,
      eventId,
      option,
      amount,
      signed: true,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Forward al Core API con JWS
    const response = await axios.post<PlaceBetResponse>(
      `${coreUrl}/internal/bets`,
      {
        userId,
        eventId,
        option,
        amount
      },
      {
        timeout: 5000,
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json',
          'X-Request-Id': req.requestId
        }
      }
    );

    // Log de apuesta exitosa
    console.log(JSON.stringify({
      type: 'bet',
      action: 'placed',
      userId,
      eventId,
      betId: response.data.bet?.betId,
      amount,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    res.status(200).json(response.data);
  } catch (error) {
    console.error('Error placing bet:', error);

    if (axios.isAxiosError(error)) {
      const status = error.response?.status || 503;
      const data = error.response?.data || {
        success: false,
        error: 'Failed to place bet',
        message: error.message
      };

      res.status(status).json(data);
      return;
    }

    res.status(500).json({
      success: false,
      error: 'Failed to place bet',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
