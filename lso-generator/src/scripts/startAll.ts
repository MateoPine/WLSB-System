import { spawn } from 'child_process';

/**
 * Start all services:
 * 1. HTTP Server (API endpoints)
 * 2. Scheduler (cron jobs + odds updater)
 * 
 * Both processes run in parallel
 */
console.log('╔════════════════════════════════════════╗');
console.log('║   🚀 LSO Generator - Full Stack       ║');
console.log('╚════════════════════════════════════════╝\n');

// Start HTTP Server
console.log('📡 Starting HTTP Server...');
const httpServer = spawn('node', ['dist/index.js'], {
  stdio: 'inherit',
  env: process.env
});

httpServer.on('error', (error) => {
  console.error('❌ HTTP Server error:', error);
  process.exit(1);
});

httpServer.on('exit', (code) => {
  console.log(`⚠️  HTTP Server exited with code ${code}`);
  process.exit(code || 1);
});

// Start Scheduler
setTimeout(() => {
  console.log('\n🤖 Starting Scheduler...\n');
  
  const scheduler = spawn('node', ['dist/scripts/scheduler.js'], {
    stdio: 'inherit',
    env: process.env
  });

  scheduler.on('error', (error) => {
    console.error('❌ Scheduler error:', error);
    httpServer.kill();
    process.exit(1);
  });

  scheduler.on('exit', (code) => {
    console.log(`⚠️  Scheduler exited with code ${code}`);
    httpServer.kill();
    process.exit(code || 1);
  });
}, 2000);

// Handle shutdown gracefully
process.on('SIGINT', () => {
  console.log('\n\n⏹️  Shutting down all services...');
  httpServer.kill();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n\n⏹️  Shutting down all services...');
  httpServer.kill();
  process.exit(0);
});
