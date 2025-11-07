import { Router, Request, Response } from 'express';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const router = Router();

/**
 * Generate fixtures endpoint
 * Triggers the fixture generation script
 */
router.post('/generate', async (req: Request, res: Response) => {
  try {
    console.log('📋 Starting fixture generation...');
    
    const { stdout, stderr } = await execAsync('npm run generate', {
      cwd: '/app',
      timeout: 300000 // 5 minutes timeout
    });

    console.log('✅ Generation completed');
    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);

    res.json({
      status: 'success',
      message: 'Fixtures generated successfully',
      timestamp: new Date().toISOString(),
      output: stdout
    });
  } catch (error: any) {
    console.error('❌ Error generating fixtures:', error);
    res.status(500).json({
      status: 'error',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
