import { Request, Response, NextFunction } from 'express';
import jwtService from '../services/jwt.service';
import sessionService from '../services/session.service';
import { JWTPayload } from '../types/auth.types';

// Extender el tipo User de Passport con nuestros campos de JWT
declare global {
  namespace Express {
    interface User extends JWTPayload {}
  }
}

/**
 * Middleware para verificar JWT y autenticar usuarios
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Obtener token del header Authorization
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      res.status(401).json({
        success: false,
        error: 'No authorization header provided',
        message: 'Please provide a valid JWT token',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Verificar formato "Bearer <token>"
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      res.status(401).json({
        success: false,
        error: 'Invalid authorization header format',
        message: 'Format should be: Bearer <token>',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const token = parts[1];

    // Verificar el token JWT
    let decoded: JWTPayload;
    try {
      decoded = jwtService.verifyToken(token);
    } catch (error) {
      res.status(401).json({
        success: false,
        error: 'Invalid or expired token',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Verificar que la sesión existe en Redis
    const sessionExists = await sessionService.sessionExists(decoded.userId);
    if (!sessionExists) {
      res.status(401).json({
        success: false,
        error: 'Session expired or invalid',
        message: 'Please login again',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Renovar TTL de la sesión (extender expiración)
    await sessionService.renewSession(decoded.userId);

    // Agregar user al request
    req.user = decoded;

    // Log de autenticación exitosa
    console.log(JSON.stringify({
      type: 'auth',
      action: 'authenticated',
      userId: decoded.userId,
      role: decoded.role,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(500).json({
      success: false,
      error: 'Authentication failed',
      message: 'Internal server error',
      timestamp: new Date().toISOString()
    });
  }
}

/**
 * Middleware opcional de autenticación (no falla si no hay token)
 */
export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      next();
      return;
    }

    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') {
      const token = parts[1];
      
      try {
        const decoded = jwtService.verifyToken(token);
        const sessionExists = await sessionService.sessionExists(decoded.userId);
        
        if (sessionExists) {
          req.user = decoded;
          await sessionService.renewSession(decoded.userId);
        }
      } catch {
        // Si falla, simplemente no agrega el user al request
      }
    }

    next();
  } catch (error) {
    // En caso de error, continúa sin autenticación
    next();
  }
}
