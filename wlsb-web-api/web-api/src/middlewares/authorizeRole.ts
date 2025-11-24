import { Request, Response, NextFunction } from 'express';

/**
 * Middleware para autorizar solo ciertos roles
 */
export function authorizeRole(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userRole = req.user?.role;

    if (!userRole) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'User role not found',
        timestamp: new Date().toISOString()
      });
      return;
    }

    if (!allowedRoles.includes(userRole)) {
      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: `Access restricted to roles: ${allowedRoles.join(', ')}`,
        timestamp: new Date().toISOString()
      });
      return;
    }

    next();
  };
}
