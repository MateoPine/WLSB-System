import { Router, Request, Response } from 'express';
import axios from 'axios';
import { authenticate } from '../middlewares/authenticate';
import { walletLoadRateLimit } from '../middlewares/rateLimit';
import { LoadWalletRequest, LoadWalletResponse, WalletBalanceResponse } from '../types/bet.types';
import cacheService from '../services/cache.service';
import jwsService from '../services/jws.service';

const router = Router();

/**
 * GET /wallet
 * Obtiene el saldo de la wallet del usuario autenticado
 * Usa el email del JWT token
 * Requiere autenticación
 */
router.get('/wallet', authenticate, async (req: Request, res: Response) => {
  try {
    const email = req.user!.email;
    const userId = req.user!.userId;

    // Intentar obtener balance desde cache
    const cachedBalance = await cacheService.getWalletBalance(userId);
    if (cachedBalance !== null) {
      console.log(JSON.stringify({
        type: 'wallet',
        action: 'get_balance',
        email,
        userId,
        source: 'cache',
        balance: cachedBalance,
        requestId: req.requestId,
        timestamp: new Date().toISOString()
      }));

      res.status(200).json({
        success: true,
        wallet: {
          walletId: userId,
          balance: cachedBalance
        }
      });
      return;
    }

    // Si no está en cache, hacer forward al Core
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    const jws = jwsService.signRequestToCore({ email }, userId);

    const coreResponse = await axios.get(
      `${coreUrl}/internal/wallet/${email}`,
      {
        timeout: 5000,
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json'
        }
      }
    );

    const { balance } = coreResponse.data;

    // Guardar en cache
    await cacheService.cacheEmailToUserId(email, userId);
    await cacheService.cacheWalletBalance(userId, balance);

    console.log(JSON.stringify({
      type: 'wallet',
      action: 'get_balance',
      email,
      userId,
      source: 'core',
      balance,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    res.status(200).json({
      success: true,
      wallet: {
        walletId: userId,
        balance
      }
    });

  } catch (error: any) {
    console.error('[Wallet] Error getting balance:', error.message);
    res.status(error.response?.status || 500).json({
      success: false,
      error: error.response?.data?.error || 'Failed to retrieve wallet balance',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /wallet/balance/:email
 * Obtiene el saldo de la wallet de un usuario
 * Requiere autenticación
 * Forward al Core API
 */
router.get('/wallet/balance/:email', authenticate, async (req: Request, res: Response) => {
  try {
    const { email } = req.params;
    const requestingUserId = req.user!.userId;

    // Validación básica
    if (!email) {
      res.status(400).json({
        success: false,
        error: 'Missing email parameter',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Intentar obtener userId desde cache
    let userId = await cacheService.getUserIdByEmail(email);
    
    // Si hay userId en cache, intentar obtener balance desde cache
    if (userId) {
      const cachedBalance = await cacheService.getWalletBalance(userId);
      if (cachedBalance !== null) {
        console.log(JSON.stringify({
          type: 'wallet',
          action: 'get_balance',
          email,
          userId,
          source: 'cache',
          balance: cachedBalance,
          requestingUserId,
          requestId: req.requestId,
          timestamp: new Date().toISOString()
        }));

        res.status(200).json({
          success: true,
          balance: cachedBalance,
          email,
          source: 'cache'
        });
        return;
      }
    }

    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

    // Firmar request con JWS (Sprint 2 Día 6)
    const jws = jwsService.signRequestToCore(
      { email },
      requestingUserId
    );

    console.log(JSON.stringify({
      type: 'wallet',
      action: 'get_balance',
      email,
      requestingUserId,
      source: 'core',
      signed: true,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Forward al Core API con JWS
    const response = await axios.get<WalletBalanceResponse>(
      `${coreUrl}/internal/wallet/${email}`,
      {
        timeout: 5000,
        headers: {
          'Authorization': `Bearer ${jws}`,
          'X-Request-Id': req.requestId
        }
      }
    );

    // Cachear la respuesta si viene con userId
    if (response.data.success && response.data.email) {
      // Extraer userId de la respuesta del Core (asumiendo que viene en la respuesta)
      const walletUserId = (response.data as any).userId;
      if (walletUserId && response.data.balance !== undefined) {
        await cacheService.cacheEmailToUserId(response.data.email, walletUserId);
        await cacheService.cacheWalletBalance(walletUserId, response.data.balance);
      }
    }

    res.status(200).json(response.data);
  } catch (error) {
    console.error('Error getting wallet balance:', error);

    if (axios.isAxiosError(error)) {
      const status = error.response?.status || 503;
      const data = error.response?.data || {
        success: false,
        error: 'Failed to get wallet balance',
        message: error.message
      };

      res.status(status).json(data);
      return;
    }

    res.status(500).json({
      success: false,
      error: 'Failed to get wallet balance',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * POST /wallet/load
 * Carga dinero en la wallet del usuario
 * Requiere autenticación y rate limiting
 * 
 * Por ahora, solo valida el token mock (sin Payment Adapter real - Sprint 1 Día 4)
 * Forward al Core API
 */
router.post('/wallet/load', authenticate, walletLoadRateLimit, async (req: Request, res: Response) => {
  try {
    const { amount, paymentToken } = req.body as LoadWalletRequest;
    const userId = req.user!.userId;
    const email = req.user!.email;

    // Validaciones básicas
    if (!amount || !paymentToken) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields',
        message: 'amount and paymentToken are required',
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

    // Validar monto mínimo y máximo
    if (amount < 10) {
      res.status(400).json({
        success: false,
        error: 'Amount too low',
        message: 'Minimum load amount is $10',
        timestamp: new Date().toISOString()
      });
      return;
    }

    if (amount > 10000) {
      res.status(400).json({
        success: false,
        error: 'Amount too high',
        message: 'Maximum load amount is $10,000',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

    // Firmar request con JWS (Sprint 2 Día 6)
    const jws = jwsService.signRequestToCore(
      { userId, email, amount, paymentToken },
      userId
    );

    console.log(JSON.stringify({
      type: 'wallet',
      action: 'load',
      userId,
      email,
      amount,
      hasPaymentToken: !!paymentToken,
      signed: true,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Forward al Core API con JWS
    // El Core se encargará de validar el payment token y procesar el pago
    const response = await axios.post<LoadWalletResponse>(
      `${coreUrl}/internal/wallet/load`,
      {
        userId,
        email,
        amount,
        token: paymentToken // Core espera 'token' no 'paymentToken'
      },
      {
        timeout: 10000, // 10 segundos para operaciones de pago
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json',
          'X-Request-Id': req.requestId
        }
      }
    );

    console.log(JSON.stringify({
      type: 'wallet',
      action: 'loaded',
      userId,
      amount,
      newBalance: response.data.newBalance,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Invalidar cache del wallet después de una carga
    await cacheService.invalidateWalletCache(userId);

    res.status(200).json(response.data);
  } catch (error) {
    console.error('Error loading wallet:', error);

    if (axios.isAxiosError(error)) {
      const status = error.response?.status || 503;
      const data = error.response?.data || {
        success: false,
        error: 'Failed to load wallet',
        message: error.message
      };

      res.status(status).json(data);
      return;
    }

    res.status(500).json({
      success: false,
      error: 'Failed to load wallet',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
