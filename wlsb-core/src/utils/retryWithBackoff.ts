/**
 * Retry configuration
 */
export interface RetryConfig {
  maxRetries: number;        // Maximum number of retry attempts
  initialDelayMs: number;    // Initial delay in ms
  maxDelayMs: number;        // Maximum delay in ms
  backoffMultiplier: number; // Multiplier for exponential backoff
  jitterMs: number;          // Random jitter to avoid thundering herd
}

/**
 * Default retry configuration for optimistic locking
 */
export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelayMs: 50,
  maxDelayMs: 1000,
  backoffMultiplier: 2,
  jitterMs: 20
};

/**
 * Retry result
 */
export interface RetryResult<T> {
  success: boolean;
  result?: T;
  error?: Error;
  attempts: number;
  totalDelayMs: number;
}

export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  shouldRetry: (error: Error) => boolean,
  config: RetryConfig = DEFAULT_RETRY_CONFIG,
  onRetry?: (attempt: number, error: Error, delayMs: number) => void
): Promise<RetryResult<T>> {
  let lastError: Error | undefined;
  let totalDelayMs = 0;

  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      const result = await operation();

      return {
        success: true,
        result,
        attempts: attempt + 1,
        totalDelayMs
      };

    } catch (error) {
      lastError = error as Error;

      if (attempt === config.maxRetries) {
        break;
      }
      if (!shouldRetry(lastError)) {
        break;
      }

      const baseDelay = config.initialDelayMs * Math.pow(config.backoffMultiplier, attempt);
      const cappedDelay = Math.min(baseDelay, config.maxDelayMs);

      const jitter = Math.random() * config.jitterMs;
      const delayMs = cappedDelay + jitter;

      totalDelayMs += delayMs;

      if (onRetry) {
        onRetry(attempt + 1, lastError, delayMs);
      }

      await sleep(delayMs);
    }
  }

  // If we get here, all retries have failed
  return {
    success: false,
    error: lastError,
    attempts: config.maxRetries + 1,
    totalDelayMs
  };
}

/**
 * Sleep helper
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Predicate to detect optimistic locking errors
 */
export function isOptimisticLockError(error: Error): boolean {
  return error.message.includes('Stale data') ||
         error.message.includes('optimistic lock') ||
         error.message.includes('version conflict');
}

/**
 * Predicate to detect deadlock errors
 */
export function isDeadlockError(error: Error): boolean {
  return error.message.includes('Deadlock') ||
         error.message.includes('deadlock') ||
         error.message.includes('Lock wait timeout');
}

/**
 * Combined predicate: retry if error is an optimistic lock or a deadlock
 */
export function isRetryableError(error: Error): boolean {
  return isOptimisticLockError(error) || isDeadlockError(error);
}
