import { sequelize } from '../../src/config/database';
import { connectMongo, closeMongo } from '../../src/config/mongodb';
import { connectRabbitMQ, closeRabbitMQ } from '../../src/config/rabbitmq';
import UserRepository from '../../src/repositories/UserRepository';
import EventRepository from '../../src/repositories/EventRepository';
import OddsRepository from '../../src/repositories/OddsRepository';
import User from '../../src/models/User';
import Event from '../../src/models/Event';
import { UserRole, EventStatus } from '../../src/types';
import { Request, Response, NextFunction } from 'express';
import { authorizeRole } from '../../src/middlewares/authorizeRole';

// Increase timeout for this test
jest.setTimeout(30000);

beforeAll(async () => {
  try {
    // Connect to databases
    await sequelize.authenticate();
    await sequelize.sync({ force: true, logging: false });
    await connectMongo();
    await connectRabbitMQ();

    console.log('[Test] Database connections established');
  } catch (error) {
    console.error('Test setup failed:', error);
    throw error;
  }
});

afterAll(async () => {
  try {
    // Close connections
    await sequelize.close();
    await closeMongo();
    await closeRabbitMQ();
  } catch (error) {
    console.error('Test teardown failed:', error);
  }
});

describe('RBAC Authorization - authorizeRole Middleware', () => {

  let fiscalUser: User;
  let adminUser: User;
  let bettorUser: User;
  let testEvent: Event;

  beforeEach(async () => {
    // Create users with different roles
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);

    fiscalUser = await UserRepository.create({
      email: `fiscal-${timestamp}-${random}@wlsb.com`,
      role: UserRole.FISCAL
    });

    adminUser = await UserRepository.create({
      email: `admin-${timestamp}-${random}@wlsb.com`,
      role: UserRole.ADMIN
    });

    bettorUser = await UserRepository.create({
      email: `bettor-${timestamp}-${random}@wlsb.com`,
      role: UserRole.BETTOR
    });

    // Create a test event
    testEvent = await EventRepository.create({
      externalId: `evt-${timestamp}-${random}`,
      homeTeam: 'Test Team A',
      awayTeam: 'Test Team B',
      league: 'Test League',
      status: EventStatus.LIVE,
      startTime: new Date()
    });

    // Create odds for the event
    await OddsRepository.create({
      eventId: testEvent.id,
      home: 2.0,
      draw: 3.0,
      away: 2.5
    });

    console.log(`[Test] Created test users and event`);
  });

  describe('authorizeRole middleware', () => {

    test('should allow FISCAL user to access endpoint requiring FISCAL role', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      // Mock request with userId set by verifyJWS
      const req = {
        userId: fiscalUser.id
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Middleware should call next() without errors
      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(req.userRole).toBe(UserRole.FISCAL);
    });

    test('should allow ADMIN user to access endpoint requiring FISCAL role', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: adminUser.id
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(req.userRole).toBe(UserRole.ADMIN);
    });

    test('should DENY BETTOR user from accessing endpoint requiring FISCAL role', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: bettorUser.id
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Middleware should return 403 Forbidden
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Forbidden'
        })
      );
    });

    test('should return 401 when userId is not present (not authenticated)', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {} as Request; // No userId

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Middleware should return 401 Unauthorized
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Unauthorized'
        })
      );
    });

    test('should return 401 when user does not exist in database', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: 'non-existent-user-id-12345'
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Middleware should return 401 Unauthorized
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Unauthorized',
          message: 'User not found'
        })
      );
    });

    test('should allow ADMIN to access ADMIN-only endpoint', async () => {
      const middleware = authorizeRole(UserRole.ADMIN);

      const req = {
        userId: adminUser.id
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    test('should DENY FISCAL from accessing ADMIN-only endpoint', async () => {
      const middleware = authorizeRole(UserRole.ADMIN);

      const req = {
        userId: fiscalUser.id
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Forbidden'
        })
      );
    });

    test('should allow any role to access endpoint with multiple allowed roles', async () => {
      const middleware = authorizeRole(UserRole.BETTOR, UserRole.FISCAL, UserRole.ADMIN);

      // Test with bettor
      const req1 = { userId: bettorUser.id } as Request;
      const res1 = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;
      const next1 = jest.fn() as NextFunction;

      await middleware(req1, res1, next1);
      expect(next1).toHaveBeenCalled();

      // Test with fiscal
      const req2 = { userId: fiscalUser.id } as Request;
      const res2 = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;
      const next2 = jest.fn() as NextFunction;

      await middleware(req2, res2, next2);
      expect(next2).toHaveBeenCalled();

      // Test with admin
      const req3 = { userId: adminUser.id } as Request;
      const res3 = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;
      const next3 = jest.fn() as NextFunction;

      await middleware(req3, res3, next3);
      expect(next3).toHaveBeenCalled();
    });
  });

  describe('Real-world scenario: Set event result', () => {

    test('FISCAL user should be able to set event result', async () => {
      // This simulates the actual flow where:
      // 1. verifyJWS sets req.userId
      // 2. authorizeRole checks if user has FISCAL or ADMIN role
      // 3. If yes, the handler executes

      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: fiscalUser.id,
        body: {
          eventId: testEvent.id,
          homeGoals: 2,
          awayGoals: 1
        }
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Authorization should pass
      expect(next).toHaveBeenCalled();
      expect(req.userRole).toBe(UserRole.FISCAL);

      // In real scenario, next() would call SetResultService
      console.log(`[Test] Fiscal user ${fiscalUser.email} authorized to set result`);
    });

    test('ADMIN user should be able to set event result', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: adminUser.id,
        body: {
          eventId: testEvent.id,
          homeGoals: 3,
          awayGoals: 0
        }
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.userRole).toBe(UserRole.ADMIN);

      console.log(`[Test] Admin user ${adminUser.email} authorized to set result`);
    });

    test('BETTOR user should NOT be able to set event result', async () => {
      const middleware = authorizeRole(UserRole.FISCAL, UserRole.ADMIN);

      const req = {
        userId: bettorUser.id,
        body: {
          eventId: testEvent.id,
          homeGoals: 1,
          awayGoals: 1
        }
      } as Request;

      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn()
      } as unknown as Response;

      const next = jest.fn() as NextFunction;

      await middleware(req, res, next);

      // Authorization should fail with 403
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Forbidden',
          message: expect.stringContaining('Required roles: fiscal, admin')
        })
      );

      console.log(`[Test] Bettor user ${bettorUser.email} correctly denied access`);
    });
  });
});
