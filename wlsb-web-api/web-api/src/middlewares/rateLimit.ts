import { Request, Response, NextFunction } from 'express';
import redisClient from '../config/redis';

interface RateLimitOptions {
  windowMs: number;      // Ventana de tiempo en milisegundos
  maxRequests: number;   // Máximo de requests en la ventana
  keyPrefix: string;     // Prefijo para la key de Redis
  message?: string;      // Mensaje de error personalizado
}

/**
 * Middleware de rate limiting usando Redis
 * Implementa sliding window con expiración automática
 */
export function rateLimit(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    keyPrefix,
    message = 'Too many requests, please try again later'
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const redis = redisClient.getClient();
      
      // Identificador único: IP del cliente o userId si está autenticado
      const identifier = req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown';
      
      // Key de Redis: rate:{prefix}:{identifier}:{window}
      const now = Date.now();
      const windowStart = Math.floor(now / windowMs);
      const key = `rate:${keyPrefix}:${identifier}:${windowStart}`;

      // Incrementar contador
      const current = await redis.incr(key);

      // Si es la primera request de esta ventana, establecer TTL
      if (current === 1) {
        const ttlSeconds = Math.ceil(windowMs / 1000);
        await redis.expire(key, ttlSeconds);
      }

      // Headers informativos
      res.setHeader('X-RateLimit-Limit', maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - current));
      res.setHeader('X-RateLimit-Reset', (windowStart + 1) * windowMs);

      // Verificar límite
      if (current > maxRequests) {
        console.log(JSON.stringify({
          type: 'rate_limit',
          action: 'blocked',
          identifier,
          prefix: keyPrefix,
          current,
          max: maxRequests,
          requestId: req.requestId,
          timestamp: new Date().toISOString()
        }));

        res.status(429).json({
          success: false,
          error: 'Rate limit exceeded',
          message,
          retryAfter: Math.ceil(windowMs / 1000),
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Log de rate limit info (solo si está cerca del límite)
      if (current > maxRequests * 0.8) {
        console.log(JSON.stringify({
          type: 'rate_limit',
          action: 'warning',
          identifier,
          prefix: keyPrefix,
          current,
          max: maxRequests,
          remaining: maxRequests - current,
          requestId: req.requestId,
          timestamp: new Date().toISOString()
        }));
      }

      next();
    } catch (error) {
      console.error('Rate limit error:', error);
      // En caso de error con Redis, permitir el request (fail open)
      next();
    }
  };
}

/**
 * Rate limiters pre-configurados
 */

// Rate limit general (5000 requests por minuto por IP - ajustado para load testing)
export const generalRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  maxRequests: 5000,
  keyPrefix: 'general',
  message: 'Too many requests from this IP, please try again in a minute'
});

// Rate limit para bets (1000 apuestas por minuto por usuario - ajustado para load testing)
export const betsRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  maxRequests: 1000,
  keyPrefix: 'bets',
  message: 'Too many bets, please slow down. Maximum 1000 bets per minute'
});

// Rate limit para wallet load (200 cargas por minuto por usuario - ajustado para load testing)
export const walletLoadRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  maxRequests: 200,
  keyPrefix: 'wallet-load',
  message: 'Too many wallet load attempts. Maximum 200 per minute'
});

// Rate limit para auth (500 logins por minuto por IP - ajustado para load testing)
export const authRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  maxRequests: 500,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts, please try again later'
});
