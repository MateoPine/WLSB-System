import express, { Request, Response, Router } from 'express';
import { PlaceBetService } from '../services/PlaceBetService';
import { GetBalanceService } from '../services/GetBalanceService';
import { LoadWalletService } from '../services/LoadWalletService';
import { ListEventsService } from '../services/ListEventsService';

const router: Router = express.Router();

// Instanciar services
const placeBetService = new PlaceBetService();
const getBalanceService = new GetBalanceService();
const loadWalletService = new LoadWalletService();
const listEventsService = new ListEventsService();

/**
 * POST /internal/bets
 * 
 * Crear una apuesta
 * Body: { userId, eventId, option, amount }
 */
router.post('/bets', async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, eventId, option, amount } = req.body;
    
    if (!userId || !eventId || !option || !amount) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: userId, eventId, option, amount'
      });
      return;
    }
    
    const result = await placeBetService.execute(userId, eventId, option, parseFloat(amount));
    
    res.status(201).json(result);
  } catch (error) {
    console.error('[PlaceBet] Error:', (error as Error).message);
    res.status(400).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * GET /internal/wallet/:email
 * 
 * Obtener balance de usuario por email
 */
router.get('/wallet/:email', async (req: Request, res: Response) => {
  try {
    const { email } = req.params;
    
    const result = await getBalanceService.execute(email);
    
    res.json(result);
  } catch (error) {
    console.error('[GetBalance] Error:', (error as Error).message);
    
    const statusCode = (error as Error).message.includes('not found') ? 404 : 400;
    
    res.status(statusCode).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * POST /internal/wallet/load
 * 
 * Cargar dinero a wallet
 * Body: { userId, amount, token }
 */
router.post('/wallet/load', async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, amount, token } = req.body;
    
    if (!userId || !amount || !token) {
      res.status(400).json({
        error: 'Missing required fields: userId, amount, token'
      });
      return;
    }
    
    const result = await loadWalletService.execute(userId, parseFloat(amount), token);
    
    res.json(result);
  } catch (error) {
    console.error('[LoadWallet] Error:', (error as Error).message);
    res.status(400).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * GET /internal/events
 * 
 * Listar eventos con sus odds
 * Query params:
 *   - status: 'live' | 'upcoming' | 'finished' (opcional)
 */
router.get('/events', async (req: Request, res: Response) => {
  try {
    const { status } = req.query;
    
    const result = await listEventsService.execute({ 
      status: status as 'live' | 'upcoming' | 'finished' | undefined 
    });
    
    res.json(result);
    
  } catch (error) {
    console.error('[ListEvents] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

export default router;
