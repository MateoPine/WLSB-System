import 'dotenv/config';
import cron from 'node-cron';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * Scheduler Service - Automated Task Management
 * 
 * Runs as a daemon/background service with the following schedules:
 * - Weekly fixture generation (every Monday at 02:00 AM)
 * - Weekly cleanup (every Monday at 01:00 AM, before generation)
 * - Continuous odds updates (every 60 seconds)
 * 
 * Usage: npm run scheduler
 */
class SchedulerService {
  private fixtureGenerationCron: string;
  private cleanupCron: string;
  private oddsUpdateInterval: number;
  private oddsUpdateTimer: NodeJS.Timeout | null = null;

  constructor() {
    // Default: Every Monday at 02:00 AM
    this.fixtureGenerationCron = process.env.FIXTURE_GENERATION_CRON || '0 2 * * 1';
    
    // Default: Every Monday at 01:00 AM (1 hour before fixture generation)
    this.cleanupCron = process.env.CLEANUP_CRON || '0 1 * * 1';
    
    // Default: 60 seconds
    this.oddsUpdateInterval = parseInt(process.env.ODDS_UPDATE_INTERVAL_SECONDS || '60', 10) * 1000;
  }

  /**
   * Start all scheduled tasks
   */
  start() {
    console.log('╔════════════════════════════════════════╗');
    console.log('║   🤖 LSO Generator Scheduler          ║');
    console.log('╚════════════════════════════════════════╝\n');

    console.log('📅 Schedule Configuration:');
    console.log(`   Fixture Generation: ${this.fixtureGenerationCron} (${this.describeCron(this.fixtureGenerationCron)})`);
    console.log(`   Cleanup Old Files:  ${this.cleanupCron} (${this.describeCron(this.cleanupCron)})`);
    console.log(`   Odds Updates:       Every ${this.oddsUpdateInterval / 1000}s (continuous)`);
    console.log('');

    // Schedule weekly fixture generation
    cron.schedule(this.fixtureGenerationCron, async () => {
      console.log('\n🔔 [CRON] Weekly fixture generation triggered');
      await this.runFixtureGeneration();
    });

    // Schedule weekly cleanup
    cron.schedule(this.cleanupCron, async () => {
      console.log('\n🔔 [CRON] Weekly cleanup triggered');
      await this.runCleanup();
    });

    // Start continuous odds updates
    this.startOddsUpdater();

    console.log('✅ Scheduler started successfully');
    console.log('🔄 Running in daemon mode (continuous)');
    console.log('⏸️  Press Ctrl+C to stop\n');

    // Run initial fixture generation if no fixtures exist
    this.runInitialSetup();

    // Keep process alive
    process.on('SIGINT', () => {
      console.log('\n\n⏹️  Shutting down scheduler...');
      if (this.oddsUpdateTimer) {
        clearInterval(this.oddsUpdateTimer);
      }
      console.log('👋 Goodbye!');
      process.exit(0);
    });
  }

  /**
   * Run fixture generation script
   */
  private async runFixtureGeneration() {
    const startTime = Date.now();
    console.log(`⏳ [${new Date().toISOString()}] Starting fixture generation...`);
    
    try {
      const { stdout, stderr } = await execAsync('npm run generate', {
        cwd: '/app',
        env: process.env as NodeJS.ProcessEnv
      });
      
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(stdout);
      if (stderr) console.error(stderr);
      console.log(`✅ [${new Date().toISOString()}] Fixture generation completed in ${duration}s\n`);
    } catch (error: any) {
      console.error(`❌ [${new Date().toISOString()}] Fixture generation failed:`, error.message);
    }
  }

  /**
   * Run cleanup script
   */
  private async runCleanup() {
    const startTime = Date.now();
    console.log(`⏳ [${new Date().toISOString()}] Starting cleanup...`);
    
    try {
      const { stdout, stderr } = await execAsync('npm run cleanup', {
        cwd: '/app',
        env: process.env as NodeJS.ProcessEnv
      });
      
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(stdout);
      if (stderr) console.error(stderr);
      console.log(`✅ [${new Date().toISOString()}] Cleanup completed in ${duration}s\n`);
    } catch (error: any) {
      console.error(`❌ [${new Date().toISOString()}] Cleanup failed:`, error.message);
    }
  }

  /**
   * Start continuous odds updater
   */
  private startOddsUpdater() {
    console.log(`🔄 Starting continuous odds updater (every ${this.oddsUpdateInterval / 1000}s)...`);
    
    // Run immediately on start
    this.runOddsUpdate();
    
    // Then run on interval
    this.oddsUpdateTimer = setInterval(() => {
      this.runOddsUpdate();
    }, this.oddsUpdateInterval);
  }

  /**
   * Run odds update cycle
   */
  private async runOddsUpdate() {
    const timestamp = new Date().toISOString();
    console.log(`📊 [${timestamp}] Running odds update cycle...`);
    
    try {
      const { stdout } = await execAsync('npm run update-odds-once', {
        cwd: '/app',
        env: process.env as NodeJS.ProcessEnv
      });
      
      // Only log if there were actual updates
      if (stdout.includes('📡 Publishing') || stdout.includes('✅ Published')) {
        console.log(stdout);
      }
    } catch (error: any) {
      // Silent fail for odds updates (they might fail if no live matches)
      if (error.message.includes('No live matches found')) {
        // This is normal, don't log
      } else {
        console.error(`⚠️  [${timestamp}] Odds update warning:`, error.message);
      }
    }
  }

  /**
   * Run initial setup on first start
   */
  private async runInitialSetup() {
    console.log('🔍 Checking for existing fixtures...');
    
    try {
      const { stdout } = await execAsync('ls -la generated/fixtures-*.json 2>/dev/null || echo "none"', {
        cwd: '/app',
        shell: '/bin/sh'
      });
      
      if (stdout.includes('none') || stdout.trim() === '') {
        console.log('📭 No existing fixtures found. Running initial generation...\n');
        await this.runFixtureGeneration();
      } else {
        console.log('✅ Existing fixtures found. Skipping initial generation.\n');
      }
    } catch {
      console.log('⚠️  Could not check fixtures. Running initial generation...\n');
      await this.runFixtureGeneration();
    }
  }

  /**
   * Describe a cron expression in human-readable format
   */
  private describeCron(cronExpr: string): string {
    const parts = cronExpr.split(' ');
    if (parts.length !== 5) return cronExpr;

    const [minute, hour, , , dayOfWeek] = parts;
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    
    if (dayOfWeek !== '*') {
      const dayName = days[parseInt(dayOfWeek)];
      return `Every ${dayName} at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
    }
    
    return `Daily at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  }
}

// Start scheduler
const scheduler = new SchedulerService();
scheduler.start();
