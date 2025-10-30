import express, { Request, Response, Router } from 'express';
import PlaceBetUseCase from '../use-cases/PlaceBetUseCase';
import GetBalanceUseCase from '../use-cases/GetBalanceUseCase';
import LoadWalletUseCase from '../use-cases/LoadWalletUseCase';
import EventRepository from '../repositories/EventRepository';
import { EventStatus } from '../types';
import { Odds, Event } from '../models';

const router: Router = express.Router();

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
        error: 'Missing required fields: userId, eventId, option, amount'
      });
      return;
    }
    
    const bet = await PlaceBetUseCase.execute(userId, eventId, option, parseFloat(amount));
    
    res.status(201).json({
      success: true,
      bet: {
        id: bet.id,
        eventId: bet.event_id,
        option: bet.option,
        amount: parseFloat(bet.amount.toString()),
        oddValue: parseFloat(bet.odd_value.toString()),
        potentialWin: parseFloat(bet.potential_win.toString()),
        status: bet.status,
        placedAt: bet.placed_at
      }
    });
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
    
    const balance = await GetBalanceUseCase.execute(email);
    
    res.json({
      success: true,
      ...balance
    });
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
    
    const result = await LoadWalletUseCase.execute(userId, parseFloat(amount), token);
    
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
    
    let events;
    
    if (status === 'live') {
      events = await EventRepository.findLiveEvents();
    } else if (status === 'upcoming') {
      events = await EventRepository.findUpcoming();
    } else if (status === 'finished') {
      events = await EventRepository.findByStatus(EventStatus.FINISHED);
    } else {
      events = await EventRepository.findAll();
    }
    
    const eventsWithOdds = await Promise.all(
      events.map(async (event: Event) => {
        const odds = await Odds.findOne({ where: { event_id: event.id } });
        
        return {
          id: event.id,
          externalId: event.external_id,
          homeTeam: event.home_team,
          awayTeam: event.away_team,
          league: event.league,
          status: event.status,
          startTime: event.start_time,
          result: event.status === 'finished' ? {
            home: event.result_home,
            away: event.result_away
          } : null,
          odds: odds ? {
            home: parseFloat(odds.home.toString()),
            draw: parseFloat(odds.draw.toString()),
            away: parseFloat(odds.away.toString()),
            version: odds.version,
            updatedAt: odds.updated_at
          } : null
        };
      })
    );
    
    res.json({
      success: true,
      count: eventsWithOdds.length,
      events: eventsWithOdds
    });
    
  } catch (error) {
    console.error('[ListEvents] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

export default router;
