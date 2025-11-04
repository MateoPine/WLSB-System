import dotenv from 'dotenv';
import { RabbitMQConfig, SlackConfig, ServerConfig } from '../types';

// Load environment variables
dotenv.config();

// Validate required environment variables
const requiredEnvVars = [
  'RABBITMQ_URL',
  'RABBITMQ_QUEUE',
  'RABBITMQ_EXCHANGE',
  'SLACK_TOKEN',
  'SLACK_CHANNEL',
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

// RabbitMQ Configuration
export const rabbitMQConfig: RabbitMQConfig = {
  url: process.env.RABBITMQ_URL as string,
  queue: process.env.RABBITMQ_QUEUE as string,
  exchange: process.env.RABBITMQ_EXCHANGE as string,
};

// Slack Configuration
export const slackConfig: SlackConfig = {
  token: process.env.SLACK_TOKEN as string,
  channel: process.env.SLACK_CHANNEL as string,
};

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
