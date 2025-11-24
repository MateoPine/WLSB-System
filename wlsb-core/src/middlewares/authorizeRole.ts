import { Request, Response, NextFunction, RequestHandler } from 'express';
import { UserRole } from '../types';
import User from '../models/User';

/**
 * Extend Express Request to include user role
 */
declare global {
  namespace Express {
    interface Request {
      userRole?: UserRole;
    }
  }
}

/**
 * Middleware to authorize user based on roles
 * Must be used AFTER verifyJWS middleware (which sets req.userId)
 *
 * @param allowedRoles - List of roles that are allowed to access the endpoint
 * @returns Express middleware function
 *
 * @example
 * router.post(
 *   '/events/result',
 *   verifyJWS,
 *   authorizeRole(UserRole.FISCAL, UserRole.ADMIN),
 *   async (req, res) => { ... }
 * );
 */
export function authorizeRole(...allowedRoles: UserRole[]): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // 1. Verify that user is authenticated (userId must come from verifyJWS)
      if (!req.userId) {
        console.warn('[authorizeRole] No userId found in request. verifyJWS middleware may not have run.');
        res.status(401).json({
          success: false,
          error: 'Unauthorized',
          message: 'Authentication required'
        });
        return;
      }

      // 2. Fetch user from database to get their role
      const user = await User.findByPk(req.userId);

      if (!user) {
        console.warn(`[authorizeRole] User ${req.userId} not found in database`);
        res.status(401).json({
          success: false,
          error: 'Unauthorized',
          message: 'User not found'
        });
        return;
      }

      // 3. Check if user's role is in the allowed roles
      const userRole = user.role;
      req.userRole = userRole; // Store role in request for downstream handlers

      if (!allowedRoles.includes(userRole)) {
        console.warn(
          `[authorizeRole] User ${req.userId} with role ${userRole} attempted to access endpoint requiring roles: ${allowedRoles.join(', ')}`
        );
        res.status(403).json({
          success: false,
          error: 'Forbidden',
          message: `Access denied. Required roles: ${allowedRoles.join(', ')}`
        });
        return;
      }

      // 4. User has required role - allow access
      console.log(`[authorizeRole] User ${req.userId} authorized with role ${userRole}`);
      next();

    } catch (error) {
      console.error('[authorizeRole] Error during authorization:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        message: 'Authorization check failed'
      });
    }
  };
}
