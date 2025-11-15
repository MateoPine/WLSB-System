import express, { Request, Response, Router } from 'express';
import { PlaceBetService } from '../services/PlaceBetService';
import { GetBalanceService } from '../services/GetBalanceService';
import { LoadWalletService } from '../services/LoadWalletService';
import { ListEventsService } from '../services/ListEventsService';
import { SetResultService } from '../services/SetResultService';
import { FilterManagementService } from '../services/FilterManagementService';
import EventFilterService from '../services/EventFilterService';
import { Event, Odds } from '../models';
import { verifyJWS } from '../middlewares/verifyJWS';
import { authorizeRole } from '../middlewares/authorizeRole';
import { UserRole } from '../types';
import UserRepository from '../repositories/UserRepository';

const router: Router = express.Router();

// Aplicar middleware JWS a TODAS las rutas /internal/*
console.log('🔐 [Internal Routes] Aplicando middleware verifyJWS a todas las rutas /internal/*');
router.use(verifyJWS);

// Instanciar services
const placeBetService = new PlaceBetService();
const getBalanceService = new GetBalanceService();
const loadWalletService = new LoadWalletService();
const listEventsService = new ListEventsService();
const setResultService = new SetResultService();
const filterManagementService = new FilterManagementService();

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

/**
 * GET /internal/metrics
 * 
 * Estadísticas del sistema LSO
 */
router.get('/metrics', async (_req: Request, res: Response) => {
  try {
    const startTime = process.uptime();
    
    // 1. Obtener stats de filtros
    const filterStats = await EventFilterService.getStats();
    
    // 2. Contar eventos en BD
    const totalEvents = await Event.count();
    const totalOdds = await Odds.count();
    
    // 3. Stats por estado
    const eventsByStatus = {
      pending: await Event.count({ where: { status: 'pending' } }),
      live: await Event.count({ where: { status: 'live' } }),
      finished: await Event.count({ where: { status: 'finished' } }),
    };
    
    res.json({
      success: true,
      metrics: {
        uptime: {
          seconds: Math.floor(startTime),
          formatted: formatUptime(startTime),
        },
        database: {
          totalEvents,
          totalOdds,
          eventsByStatus,
        },
        filters: {
          activeFilters: filterStats.totalActive,
          byType: filterStats.byType,
        },
        timestamp: new Date().toISOString(),
      },
    });
    
  } catch (error) {
    console.error('[Metrics] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * POST /internal/users
 * Crea o busca un usuario (usado por OAuth)
 */
router.post('/users', async (req: Request, res: Response) => {
  try {
    const { email, externalId, role } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Email is required'
      });
    }

    // Buscar usuario existente
    let user = await UserRepository.findByEmail(email);

    // Si no existe, crear nuevo usuario con wallet
    if (!user) {
      user = await UserRepository.create({
        email,
        externalId,
        role: role || 'player'
      });
      console.log(`[Internal API] Created new user: ${email} with wallet`);

      // Re-fetch para obtener el wallet incluido
      user = await UserRepository.findByEmail(email);
      if (!user) {
        throw new Error('User was created but could not be retrieved');
      }
    } else {
      console.log(`[Internal API] Found existing user: ${email}`);
    }

    // El wallet viene incluido desde UserRepository.findByEmail
    const wallet = user.wallet;

    return res.status(200).json({
      success: true,
      data: {
        userId: user.id,
        email: user.email,
        role: user.role,
        wallet: wallet ? {
          id: wallet.id,
          balance: parseFloat(wallet.balance.toString())
        } : null
      }
    });

  } catch (error) {
    console.error('[Internal API] Error creating/finding user:', (error as Error).message);
    return res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * POST /internal/events/result
 *
 * Establecer el resultado de un evento
 * Body: { eventId, homeGoals, awayGoals }
 *
 * Responsabilidades:
 * - Actualizar resultado del evento
 * - Calcular ganadores
 * - Pagar a ganadores
 * - Calcular P&L del operador
 *
 * Autorización: Solo usuarios con rol FISCAL o ADMIN
 */
router.post(
  '/events/result',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId, homeGoals, awayGoals } = req.body;

    // Validar campos requeridos
    if (!eventId || homeGoals === undefined || awayGoals === undefined) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: eventId, homeGoals, awayGoals'
      });
      return;
    }

    // Ejecutar servicio
    const result = await setResultService.execute({
      eventId,
      homeGoals: parseInt(homeGoals),
      awayGoals: parseInt(awayGoals)
    });

    console.log(`[SetResult] Event ${eventId} result set: ${homeGoals}-${awayGoals}. P&L: ${result.result.operatorProfitLoss}`);

    res.status(200).json(result);

  } catch (error) {
    console.error('[SetResult] Error:', (error as Error).message);
    res.status(400).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * GET /internal/filters
 *
 * Listar filtros de eventos
 * Query params:
 *   - filterType: 'league' | 'sport' | 'country' (opcional)
 *   - isActive: 'true' | 'false' (opcional)
 */
router.get('/filters', async (req: Request, res: Response) => {
  try {
    const { filterType, isActive } = req.query;

    const result = await filterManagementService.list(
      filterType as string | undefined,
      isActive === 'true' ? true : isActive === 'false' ? false : undefined
    );

    res.json(result);

  } catch (error) {
    console.error('[ListFilters] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * POST /internal/filters
 *
 * Crear un nuevo filtro de eventos
 * Body: { filterType, filterValue, isActive? }
 *
 * Autorización: Solo FISCAL o ADMIN
 */
router.post(
  '/filters',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { filterType, filterValue, isActive } = req.body;

      // Validar campos requeridos
      if (!filterType || !filterValue) {
        res.status(400).json({
          success: false,
          error: 'Missing required fields: filterType, filterValue'
        });
        return;
      }

      const result = await filterManagementService.create(
        { filterType, filterValue, isActive },
        req.userId
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(201).json(result);

    } catch (error) {
      console.error('[CreateFilter] Error:', (error as Error).message);
      res.status(500).json({
        success: false,
        error: (error as Error).message
      });
    }
  }
);

/**
 * PUT /internal/filters/:id
 *
 * Actualizar un filtro existente
 * Body: { filterValue?, isActive? }
 *
 * Autorización: Solo FISCAL o ADMIN
 */
router.put(
  '/filters/:id',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const { filterValue, isActive } = req.body;

      const filterId = parseInt(id);
      if (isNaN(filterId)) {
        res.status(400).json({
          success: false,
          error: 'Invalid filter ID'
        });
        return;
      }

      const result = await filterManagementService.update(
        filterId,
        { filterValue, isActive },
        req.userId
      );

      if (!result.success) {
        const statusCode = result.error?.includes('not found') ? 404 : 400;
        res.status(statusCode).json(result);
        return;
      }

      res.json(result);

    } catch (error) {
      console.error('[UpdateFilter] Error:', (error as Error).message);
      res.status(500).json({
        success: false,
        error: (error as Error).message
      });
    }
  }
);

/**
 * DELETE /internal/filters/:id
 *
 * Eliminar (desactivar) un filtro
 *
 * Autorización: Solo FISCAL o ADMIN
 */
router.delete(
  '/filters/:id',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;

      const filterId = parseInt(id);
      if (isNaN(filterId)) {
        res.status(400).json({
          success: false,
          error: 'Invalid filter ID'
        });
        return;
      }

      const result = await filterManagementService.delete(filterId, req.userId);

      if (!result.success) {
        const statusCode = result.error?.includes('not found') ? 404 : 400;
        res.status(statusCode).json(result);
        return;
      }

      res.json(result);

    } catch (error) {
      console.error('[DeleteFilter] Error:', (error as Error).message);
      res.status(500).json({
        success: false,
        error: (error as Error).message
      });
    }
  }
);

/**
 * Helper para formatear uptime
 */
function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hours}h ${minutes}m ${secs}s`;
}

export default router;
