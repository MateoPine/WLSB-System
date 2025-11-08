import { Router, Request, Response } from 'express';
import jwsService from '../services/jwsService';

const router = Router();

/**
 * GET /.well-known/jwks.json
 * Public endpoint to expose the public key in JWKS format
 */
router.get('/.well-known/jwks.json', async (req: Request, res: Response) => {
  try {
    if (!jwsService.isInitialized()) {
      return res.status(503).json({
        error: 'JWS Service not initialized',
      });
    }

    const jwks = await jwsService.getJWKS();
    res.json(jwks);
  } catch (error) {
    console.error('Error generating JWKS:', error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

export default router;
