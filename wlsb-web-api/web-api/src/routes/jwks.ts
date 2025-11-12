/**
 * Endpoint JWKS (JSON Web Key Set)
 * Expone la clave pública de Web API para que Core pueda verificar JWS
 * 
 * GET /.well-known/jwks.json
 */

import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

const router = Router();

/**
 * GET /.well-known/jwks.json
 * Retorna el JSON Web Key Set con la clave pública RSA de Web API
 */
router.get('/.well-known/jwks.json', async (req: Request, res: Response) => {
  try {
    const jwkPath = path.join(__dirname, '../../keys/public.jwk');

    // Verificar que existe el archivo JWK
    if (!fs.existsSync(jwkPath)) {
      console.error('❌ JWK no encontrado. Ejecuta: npm run generate-keys');
      res.status(500).json({
        error: 'JWKS not available',
        message: 'Public key not found. Run npm run generate-keys'
      });
      return;
    }

    // Leer y parsear JWK
    const jwkContent = fs.readFileSync(jwkPath, 'utf-8');
    const jwk = JSON.parse(jwkContent);

    console.log(JSON.stringify({
      type: 'jwks',
      action: 'served',
      kid: jwk.kid,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Retornar en formato JWKS estándar
    res.json({
      keys: [jwk]
    });
  } catch (error) {
    console.error('❌ Error sirviendo JWKS:', error);
    res.status(500).json({
      error: 'Failed to load JWKS',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
