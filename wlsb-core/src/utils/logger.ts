/**
 * Logger estructurado con formato JSON
 * Día 15: Logs estructurados para mejor observabilidad
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

export interface LogContext {
  requestId?: string;
  userId?: string;
  eventId?: string;
  [key: string]: any;
}

class Logger {
  private service: string;

  constructor(serviceName: string) {
    this.service = serviceName;
  }

  /**
   * Log genérico con formato JSON
   */
  private log(level: LogLevel, message: string, context?: LogContext): void {
    const logEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: this.service,
      message,
      ...context
    };

    const output = JSON.stringify(logEntry);

    switch (level) {
      case 'error':
        console.error(output);
        break;
      case 'warn':
        console.warn(output);
        break;
      case 'debug':
        if (process.env.NODE_ENV === 'development' || process.env.LOG_LEVEL === 'debug') {
          console.log(output);
        }
        break;
      default:
        console.log(output);
    }
  }

  /**
   * Info log
   */
  info(message: string, context?: LogContext): void {
    this.log('info', message, context);
  }

  /**
   * Warning log
   */
  warn(message: string, context?: LogContext): void {
    this.log('warn', message, context);
  }

  /**
   * Error log
   */
  error(message: string, error?: Error, context?: LogContext): void {
    this.log('error', message, {
      ...context,
      error: error ? {
        message: error.message,
        stack: error.stack,
        name: error.name
      } : undefined
    });
  }

  /**
   * Debug log (solo en desarrollo)
   */
  debug(message: string, context?: LogContext): void {
    this.log('debug', message, context);
  }

  /**
   * Log de request HTTP
   */
  request(method: string, path: string, context?: LogContext): void {
    this.info(`${method} ${path}`, { type: 'http_request', ...context });
  }

  /**
   * Log de response HTTP
   */
  response(method: string, path: string, statusCode: number, duration: number, context?: LogContext): void {
    this.info(`${method} ${path} - ${statusCode} (${duration}ms)`, {
      type: 'http_response',
      statusCode,
      duration,
      ...context
    });
  }

  /**
   * Log de health check
   */
  health(status: string, dependencies: Record<string, string>, context?: LogContext): void {
    this.info(`Health check: ${status}`, {
      type: 'health_check',
      status,
      dependencies,
      ...context
    });
  }

  /**
   * Log de shutdown
   */
  shutdown(reason: string, context?: LogContext): void {
    this.warn(`Shutting down: ${reason}`, { type: 'shutdown', ...context });
  }

  /**
   * Log de worker
   */
  worker(workerName: string, action: string, context?: LogContext): void {
    this.info(`[${workerName}] ${action}`, { type: 'worker', worker: workerName, ...context });
  }
}

// Singleton instance para Core
export const logger = new Logger('wlsb-core');

// Factory para crear loggers con diferentes nombres de servicio
export function createLogger(serviceName: string): Logger {
  return new Logger(serviceName);
}
