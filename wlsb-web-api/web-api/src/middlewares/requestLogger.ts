import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

// Extender el tipo Request para incluir requestId
declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

/**
 * Middleware para agregar un requestId único a cada petición
 * y hacer logging estructurado
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  // Generar requestId único o usar el que viene en el header
  req.requestId = (req.headers['x-request-id'] as string) || uuidv4();
  
  // Agregar requestId al response header
  res.setHeader('X-Request-Id', req.requestId);

  // Timestamp de inicio
  const startTime = Date.now();

  // Log de la request entrante
  console.log(JSON.stringify({
    type: 'request',
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    query: req.query,
    ip: req.ip || req.socket.remoteAddress,
    userAgent: req.headers['user-agent'],
    timestamp: new Date().toISOString()
  }));

  // Interceptar el final de la response
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    
    console.log(JSON.stringify({
      type: 'response',
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      timestamp: new Date().toISOString()
    }));
  });

  next();
}
