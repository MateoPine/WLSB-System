import express from 'express';
import config from './config';
import { SlackAdapter } from './adapters/SlackAdapter';
import { NotificationService } from './services/NotificationService';
import { RabbitMQConsumer } from './infrastructure/RabbitMQConsumer';
import { createHealthRouter } from './api/healthRouter';

const app = express();

// Middleware
app.use(express.json());

// Graceful shutdown handler
let isShuttingDown = false;

async function main() {
  try {
    console.log('🚀 Starting Notification Service...');
    console.log(`Environment: ${config.server.nodeEnv}`);

    // 1. Initialize Slack Adapter (optional)
    const adapters = [];
    if (config.slack.token && config.slack.channel) {
      console.log('\n📱 Initializing Slack Adapter...');
      try {
        const slackAdapter = new SlackAdapter(config.slack.token, config.slack.channel);
        await slackAdapter.initialize();
        adapters.push(slackAdapter);
      } catch (error) {
        console.warn('⚠️  Failed to initialize Slack adapter:', error);
        console.warn('   Continuing without Slack notifications');
      }
    } else {
      console.log('\n⚠️  Slack not configured, skipping Slack adapter');
    }

    // 2. Create Notification Service with adapters (extensible)
    const notificationService = new NotificationService(adapters);

    // 3. Initialize RabbitMQ Consumer
    console.log('\n🐰 Initializing RabbitMQ Consumer...');
    const rabbitMQConsumer = new RabbitMQConsumer(config.rabbitmq);
    await rabbitMQConsumer.connect();

    // 4. Start consuming messages
    await rabbitMQConsumer.consume(async (message) => {
      if (isShuttingDown) {
        console.log('[Main] Shutting down, rejecting new messages');
        return;
      }
      await notificationService.processMessage(message);
    });

    // 5. Setup HTTP server for health checks
    app.use('/api/v1', createHealthRouter(notificationService, rabbitMQConsumer));

    const server = app.listen(config.server.port, () => {
      console.log(`\n✅ Notification Service is running!`);
      console.log(`   - HTTP Server: http://localhost:${config.server.port}`);
      console.log(`   - Health Check: http://localhost:${config.server.port}/api/v1/health`);
      console.log(`   - RabbitMQ Queue: ${config.rabbitmq.queue}`);
      console.log(`   - Slack Channel: #${config.slack.channel}`);
      console.log('\n👂 Listening for notifications...\n');
    });

    // Graceful shutdown handlers
    const shutdown = async (signal: string) => {
      if (isShuttingDown) {
        return;
      }
      isShuttingDown = true;

      console.log(`\n${signal} received, shutting down gracefully...`);

      // Stop accepting new connections
      server.close(() => {
        console.log('HTTP server closed');
      });

      try {
        // Close RabbitMQ connection
        await rabbitMQConsumer.close();
        console.log('RabbitMQ connection closed');

        console.log('✅ Shutdown complete');
        process.exit(0);
      } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // Handle uncaught errors
    process.on('unhandledRejection', (reason, promise) => {
      console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    });

    process.on('uncaughtException', (error) => {
      console.error('Uncaught Exception:', error);
      shutdown('UNCAUGHT_EXCEPTION');
    });
  } catch (error) {
    console.error('❌ Failed to start Notification Service:', error);
    process.exit(1);
  }
}

// Start the application
main();
