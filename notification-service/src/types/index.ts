/**
 * Domain Types for Notification Service
 */

// Event Report (REQ10 - resultado de evento individual)
export interface EventReport {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  result: string; // "2-1"
  betsReceived: number;
  betsWon: number;
  totalStaked: number;
  totalPaid: number;
  profit: number;
  profitMargin: number; // percentage
}

// Weekly Report (REQ11 - reporte semanal)
export interface WeeklyReport {
  weekStart: string; // ISO date
  weekEnd: string; // ISO date
  totalEvents: number;
  finishedEvents: number;
  upcomingEvents: number;
  totalBets: number;
  winningBets: number;
  totalStaked: number;
  totalPaid: number;
  profit: number;
  profitMargin: number; // percentage
}

// Profitability Report (per-event rentability report)
export interface ProfitabilityReport {
  event: {
    id: string;
    externalId: string;
    homeTeam: string;
    awayTeam: string;
    league: string;
    startTime: string; // ISO date
    result: {
      home: number;
      away: number;
    };
    winningOption: string; // 'home' | 'draw' | 'away'
  };
  metrics: {
    totalBets: number;
    winningBets: number;
    losingBets: number;
    totalStaked: number;
    totalPaidOut: number;
    profitability: number;
    profitMargin: string; // percentage as string (e.g., "25.00")
  };
  timestamp: string; // ISO date
}

// Generic notification data type
export type NotificationData = EventReport | WeeklyReport | ProfitabilityReport;

// Message types from RabbitMQ
export enum MessageType {
  RESULT_SET = 'result.set',
  WEEK_REPORT = 'week.report',
  PROFITABILITY_REPORT = 'notification.profitability.report',
}

// RabbitMQ Message envelope
export interface RabbitMQMessage {
  routingKey: string;
  data: NotificationData;
  timestamp: number;
  messageId?: string;
}

// Notification adapter interface (for extensibility)
export interface NotificationAdapter {
  send(type: string, data: NotificationData): Promise<void>;
  getName(): string;
  isHealthy(): Promise<boolean>;
}

// Configuration types
export interface RabbitMQConfig {
  url: string;
  queue: string;
  exchange: string;
}

export interface SlackConfig {
  token: string;
  channel: string;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
}
