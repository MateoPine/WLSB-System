import express, { Request, Response, Router } from 'express';
import { PlaceBetService } from '../services/PlaceBetService';
import { GetBalanceService } from '../services/GetBalanceService';
import { LoadWalletService } from '../services/LoadWalletService';
import { ListEventsService } from '../services/ListEventsService';
import { SetResultService } from '../services/SetResultService';
import { FilterManagementService } from '../services/FilterManagementService';
import { WeeklyReportService } from '../services/WeeklyReportService';
import EventFilterService from '../services/EventFilterService';
import { Event, Odds } from '../models';
import { verifyJWS } from '../middlewares/verifyJWS';
import { authorizeRole } from '../middlewares/authorizeRole';
import { UserRole } from '../types';
import UserRepository from '../repositories/UserRepository';

const router: Router = express.Router();

// Apply JWS middleware to ALL /internal/* routes
console.log('[Internal Routes] Applying verifyJWS middleware to all /internal/* routes');
router.use(verifyJWS);

// Instantiate services
const placeBetService = new PlaceBetService();
const getBalanceService = new GetBalanceService();
const loadWalletService = new LoadWalletService();
const listEventsService = new ListEventsService();
const setResultService = new SetResultService();
const filterManagementService = new FilterManagementService();
const weeklyReportService = new WeeklyReportService();

/**
 * POST /internal/bets
 * 
 * Create a bet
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
 * Get user balance by email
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
 * Load money into wallet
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
 * List events with their odds
 * Query params:
 *   - status: 'live' | 'upcoming' | 'finished' (optional)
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
 * LSO system statistics
 */
router.get('/metrics', async (_req: Request, res: Response) => {
  try {
    const startTime = process.uptime();
    
    // 1. Get filter stats
    const filterStats = await EventFilterService.getStats();
    
    // 2. Count events in DB
    const totalEvents = await Event.count();
    const totalOdds = await Odds.count();
    
    // 3. Stats by status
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
 * Create or find a user (used by OAuth)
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

    // Find existing user
    let user = await UserRepository.findByEmail(email);

    // If not found, create new user with wallet
    if (!user) {
      user = await UserRepository.create({
        email,
        externalId,
        role: role || 'player'
      });
      console.log(`[Internal API] Created new user: ${email} with wallet`);

      // Re-fetch to get wallet included
      user = await UserRepository.findByEmail(email);
      if (!user) {
        throw new Error('User was created but could not be retrieved');
      }
    } else {
      console.log(`[Internal API] Found existing user: ${email}`);
    }

    // Wallet comes included from UserRepository.findByEmail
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
 * POST /internal/users/validate
 * Validate user credentials (for fiscal/admin login)
 * Body: { email, password }
 * 
 * Returns user data if credentials are valid
 * This endpoint is used by Web API for local authentication
 */
router.post('/users/validate', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required'
      });
    }

    // Find user by email
    const user = await UserRepository.findByEmail(email);

    if (!user) {
      console.warn(`[ValidateUser] User not found: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials'
      });
    }

    // Verify password
    // Note: This requires the User model to have a password field and validatePassword method
    const isValidPassword = await user.validatePassword(password);

    if (!isValidPassword) {
      console.warn(`[ValidateUser] Invalid password for user: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials'
      });
    }

    // Credentials are valid
    console.log(`[ValidateUser] ✅ User validated: ${email} (role: ${user.role})`);

    return res.status(200).json({
      success: true,
      data: {
        userId: user.id,
        email: user.email,
        role: user.role
      }
    });

  } catch (error) {
    console.error('[ValidateUser] Error:', (error as Error).message);
    return res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

/**
 * POST /internal/events/result
 *
 * Set the result of an event
 * Body: { eventId, homeGoals, awayGoals }
 *
 * Responsibilities:
 * - Update event result
 * - Calculate winners
 * - Pay winners
 * - Calculate operator P&L
 *
 * Authorization: Only users with FISCAL or ADMIN role
 */
router.post(
  '/events/result',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId, homeGoals, awayGoals } = req.body;

    // Validate required fields
    if (!eventId || homeGoals === undefined || awayGoals === undefined) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields: eventId, homeGoals, awayGoals'
      });
      return;
    }

    // Execute service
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
 * List event filters
 * Query params:
 *   - filterType: 'league' | 'sport' | 'country' (optional)
 *   - isActive: 'true' | 'false' (optional)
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
 * Create a new event filter
 * Body: { filterType, filterValue, isActive? }
 *
 * Authorization: Only FISCAL or ADMIN
 */
router.post(
  '/filters',
  authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { filterType, filterValue, isActive } = req.body;

      // Validate required fields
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
 * Update an existing filter
 * Body: { filterValue?, isActive? }
 *
 * Authorization: Only FISCAL or ADMIN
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
 * Delete (deactivate) a filter
 *
 * Authorization: Only FISCAL or ADMIN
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
 * POST /internal/reports/weekly
 *
 * Generate weekly report with aggregated metrics
 * Body: { weekStart?, weekEnd? }
 *
 * Authorization: ADMIN or FISCAL
 */
router.post(
  '/reports/weekly',
  authorizeRole(UserRole.ADMIN, UserRole.FISCAL),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { weekStart, weekEnd } = req.body;

      const result = await weeklyReportService.generateWeeklyReport(
        {
          weekStart: weekStart ? new Date(weekStart) : undefined,
          weekEnd: weekEnd ? new Date(weekEnd) : undefined
        },
        req.userId!
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(201).json(result);

    } catch (error) {
      console.error('[GenerateWeeklyReport] Error:', (error as Error).message);
      res.status(500).json({
        success: false,
        error: (error as Error).message
      });
    }
  }
);

/**
 * GET /internal/reports/weekly
 *
 * List historical weekly reports
 * Query params:
 *   - limit: number of reports (default 10)
 */
router.get('/reports/weekly', async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 10;

    const result = await weeklyReportService.listReports(limit);

    res.json(result);

  } catch (error) {
    console.error('[ListWeeklyReports] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * GET /internal/reports/weekly/:id
 *
 * Get a specific report by ID
 */
router.get('/reports/weekly/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const result = await weeklyReportService.getReportById(id);

    if (!result.success) {
      res.status(404).json(result);
      return;
    }

    res.json(result);

  } catch (error) {
    console.error('[GetWeeklyReport] Error:', (error as Error).message);
    res.status(500).json({
      success: false,
      error: (error as Error).message
    });
  }
});

/**
 * Helper to format uptime
 */
function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hours}h ${minutes}m ${secs}s`;
}

export default router;
