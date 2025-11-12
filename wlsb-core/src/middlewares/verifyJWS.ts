import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import jwsVerificationService from '../services/jwsVerificationService';
import redis from '../config/redis';

// Extender Request para incluir datos verificados
declare global {
  namespace Express {
    interface Request {
      verifiedData?: any;
      userId?: string;
      issuer?: string;
    }
  }
}

/**
 * Middleware para verificar JWS en requests a /internal/*
 * Soporta múltiples emisores: Web API y LSO Adapter
 */
export async function verifyJWS(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  console.log(`🔐 [verifyJWS] Verificando request: ${req.method} ${req.path}`);
  
  try {
    // 1. Extraer JWS del header Authorization
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: 'Missing or invalid Authorization header',
        message: 'Expected format: Authorization: Bearer <jws>',
      });
      return;
    }

    const jws = authHeader.substring(7); // Remover "Bearer "

    // 2. Decodificar header para obtener kid e issuer (sin verificar aún)
    let header: any;
    try {
      const decoded = jwt.decode(jws, { complete: true });
      header = decoded?.header;

      if (!header) {
        res.status(401).json({
          success: false,
          error: 'Invalid JWS format',
          message: 'Could not decode JWS header',
        });
        return;
      }
    } catch (error) {
      res.status(401).json({
        success: false,
        error: 'Malformed JWS token',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
      return;
    }

    // 3. Determinar issuer basado en el payload o kid
    let decoded: any;
    try {
      decoded = jwt.decode(jws, { complete: true });
      const payload = decoded?.payload;

      if (!payload) {
        res.status(401).json({
          success: false,
          error: 'Invalid JWS payload',
        });
        return;
      }

      // Inferir issuer del iss claim o source
      const issuerClaim = payload.iss || payload.source;
      let issuerType: 'web-api' | 'lso-adapter';

      if (issuerClaim === 'wlsb-web-api' || issuerClaim === 'web-api') {
        issuerType = 'web-api';
      } else if (issuerClaim === 'lso-adapter' || issuerClaim === 'lso') {
        issuerType = 'lso-adapter';
      } else {
        res.status(401).json({
          success: false,
          error: 'Unknown issuer',
          message: `Issuer '${issuerClaim}' not recognized`,
        });
        return;
      }

      console.log(`🔐 Verificando JWS de ${issuerType} (kid: ${header.kid})`);

      // 4. Verificar firma con el servicio
      const verificationResult = await jwsVerificationService.verify(jws, issuerType);

      if (!verificationResult.valid) {
        console.error(`❌ Verificación JWS falló: ${verificationResult.error}`);
        res.status(401).json({
          success: false,
          error: 'Invalid or expired JWS',
          details: verificationResult.error,
        });
        return;
      }

      // 5. Anti-replay check con Redis
      const jti = verificationResult.jti;

      if (!jti) {
        res.status(401).json({
          success: false,
          error: 'Missing JTI in token',
        });
        return;
      }

      const replayKey = `jti:${issuerType}:${jti}`;
      const exists = await redis.exists(replayKey);

      if (exists) {
        console.warn(`⚠️  Replay attack detectado: ${jti} de ${issuerType}`);
        res.status(401).json({
          success: false,
          error: 'Replay attack detected',
          message: 'This token has already been used',
        });
        return;
      }

      // Marcar JTI como usado (TTL 10 minutos = 2x token expiry)
      await redis.setex(replayKey, 600, '1');

      // 6. Pasar datos verificados al request
      req.verifiedData = verificationResult.payload.data || verificationResult.payload;
      req.userId = verificationResult.userId || verificationResult.payload.userId;
      req.issuer = issuerType;

      console.log(`✅ JWS verificado: ${issuerType}, userId: ${req.userId}`);

      // Continuar al handler
      next();

    } catch (error) {
      console.error('❌ Error en middleware verifyJWS:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error during JWS verification',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  } catch (error) {
    console.error('❌ Error crítico en verifyJWS:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
}
