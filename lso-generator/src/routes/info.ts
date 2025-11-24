import { Router, Request, Response } from 'express';

const router = Router();

/**
 * Service information endpoint
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    service: 'LSO Generator v1.0 - Gemini',
    description: 'Football Only - FREE',
    endpoints: {
      health: 'GET /health',
      generate: 'POST /generate',
      info: 'GET /'
    },
    commands: {
      generate: 'npm run generate',
      test: 'npm test',
      build: 'npm run build',
      dev: 'npm run dev'
    },
    apiKeyUrl: 'https://aistudio.google.com/app/apikey'
  });
});

export default router;
