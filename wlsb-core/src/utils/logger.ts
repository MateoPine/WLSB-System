import { AsyncLocalStorage } from 'async_hooks';

// Async context for correlation ID
const asyncLocalStorage = new AsyncLocalStorage<{ correlationId: string }>();

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId?: string;
  service: string;
  data?: any;
}

class Logger {
  private service: string = 'wlsb-core';
  private isProduction: boolean = process.env.NODE_ENV === 'production';

  // Set correlation ID for current async context
  runWithCorrelationId<T>(correlationId: string, fn: () => T): T {
    return asyncLocalStorage.run({ correlationId }, fn);
  }

  // Get current correlation ID
  getCorrelationId(): string | undefined {
    return asyncLocalStorage.getStore()?.correlationId;
  }

  private formatLog(level: LogLevel, message: string, data?: any): LogEntry {
    return {
      timestamp: new Date().toISOString(),
      level,
      message,
      correlationId: this.getCorrelationId(),
      service: this.service,
      ...(data && { data })
    };
  }

  private output(entry: LogEntry): void {
    if (this.isProduction) {
      // JSON format for production (easy to parse by log aggregators)
      console.log(JSON.stringify(entry));
    } else {
      // Human-readable format for development
      const corrId = entry.correlationId ? `[${entry.correlationId}]` : '';
      const dataStr = entry.data ? ` ${JSON.stringify(entry.data)}` : '';
      console.log(`${entry.timestamp} [${entry.level.toUpperCase()}] ${corrId} ${entry.message}${dataStr}`);
    }
  }

  debug(message: string, data?: any): void {
    if (!this.isProduction) {
      this.output(this.formatLog('debug', message, data));
    }
  }

  info(message: string, data?: any): void {
    this.output(this.formatLog('info', message, data));
  }

  warn(message: string, data?: any): void {
    this.output(this.formatLog('warn', message, data));
  }

  error(message: string, data?: any): void {
    this.output(this.formatLog('error', message, data));
  }

  // Convenience methods for common patterns
  request(method: string, path: string, correlationId: string): void {
    this.info(`${method} ${path}`, { correlationId });
  }

  response(method: string, path: string, statusCode: number, durationMs: number): void {
    this.info(`${method} ${path} ${statusCode}`, { durationMs });
  }

  dbQuery(operation: string, table: string, durationMs: number): void {
    this.debug(`DB ${operation} on ${table}`, { durationMs });
  }

  queueMessage(queue: string, action: 'publish' | 'consume' | 'ack' | 'nack'): void {
    this.debug(`Queue ${action}: ${queue}`);
  }
}

export const logger = new Logger();
export default logger;
