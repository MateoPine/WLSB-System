import dotenv from 'dotenv';
import { RabbitMQConfig, SlackConfig, ServerConfig } from '../types';

// Load environment variables
dotenv.config();

// Validate required environment variables (only RabbitMQ is truly required)
const requiredEnvVars = [
  'RABBITMQ_URL',
  'RABBITMQ_QUEUE',
  'RABBITMQ_EXCHANGE',
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

// Warn if Slack is not configured
if (!process.env.SLACK_TOKEN || !process.env.SLACK_CHANNEL) {
  console.warn('⚠️  Slack not configured (SLACK_TOKEN or SLACK_CHANNEL missing)');
  console.warn('   Notifications will be logged but not sent to Slack');
}

// RabbitMQ Configuration
export const rabbitMQConfig: RabbitMQConfig = {
  url: process.env.RABBITMQ_URL as string,
  queue: process.env.RABBITMQ_QUEUE as string,
  exchange: process.env.RABBITMQ_EXCHANGE as string,
};

// Slack Configuration (optional)
export const slackConfig: SlackConfig = {
  token: process.env.SLACK_TOKEN || '',
  channel: process.env.SLACK_CHANNEL || 'general',
};

export const isSlackEnabled = !!process.env.SLACK_TOKEN && !!process.env.SLACK_CHANNEL;

// Server Configuration
export const serverConfig: ServerConfig = {
  port: parseInt(process.env.PORT || '3002', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
};

// Export all configs
export const config = {
  rabbitmq: rabbitMQConfig,
  slack: slackConfig,
  server: serverConfig,
};

export default config;
