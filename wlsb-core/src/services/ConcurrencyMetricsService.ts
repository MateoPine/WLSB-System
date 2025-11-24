import { ConcurrencyMetrics } from '../types/entities/ConcurrencyMetrics';

/**
 * Service to track concurrency metrics
 * Singleton that maintains global metrics
 */
export class ConcurrencyMetricsService {
  private static instance: ConcurrencyMetricsService;

  private metrics: ConcurrencyMetrics = {
    totalUpdates: 0,
    successfulUpdates: 0,
    failedUpdates: 0,
    optimisticLockConflicts: 0,
    totalRetries: 0,
    retriesByAttempt: {},
    avgRetriesPerUpdate: 0,
    maxRetriesReached: 0
  };

  private constructor() {}

  public static getInstance(): ConcurrencyMetricsService {
    if (!ConcurrencyMetricsService.instance) {
      ConcurrencyMetricsService.instance = new ConcurrencyMetricsService();
    }
    return ConcurrencyMetricsService.instance;
  }

  /**
   * Record an attempted update
   */
  public recordUpdateAttempt(): void {
    this.metrics.totalUpdates++;
  }

  /**
   * Record a successful update
   */
  public recordSuccessfulUpdate(attempts: number): void {
    this.metrics.successfulUpdates++;

    // Register retries (attempts - 1 because the first attempt is not a retry)
    const retries = attempts - 1;
    if (retries > 0) {
      this.metrics.totalRetries += retries;

      if (!this.metrics.retriesByAttempt[retries]) {
        this.metrics.retriesByAttempt[retries] = 0;
      }
      this.metrics.retriesByAttempt[retries]++;
    }

    this.metrics.avgRetriesPerUpdate = this.metrics.totalUpdates > 0
      ? this.metrics.totalRetries / this.metrics.totalUpdates
      : 0;
  }

  /**
   * Record a failed update
   */
  public recordFailedUpdate(maxRetriesReached: boolean): void {
    this.metrics.failedUpdates++;

    if (maxRetriesReached) {
      this.metrics.maxRetriesReached++;
    }
  }

  /**
   * Record an optimistic locking conflict
   */
  public recordOptimisticLockConflict(): void {
    this.metrics.optimisticLockConflicts++;
  }

  /**
   * Get current metrics
   */
  public getMetrics(): ConcurrencyMetrics {
    return { ...this.metrics };
  }

  /**
   * Get formatted metrics for logging
   */
  public getFormattedMetrics(): string {
    const m = this.metrics;
    const successRate = m.totalUpdates > 0
      ? ((m.successfulUpdates / m.totalUpdates) * 100).toFixed(2)
      : '0.00';

    const conflictRate = m.totalUpdates > 0
      ? ((m.optimisticLockConflicts / m.totalUpdates) * 100).toFixed(2)
      : '0.00';

    return `
[Concurrency Metrics]
  Total Updates: ${m.totalUpdates}
  Successful: ${m.successfulUpdates} (${successRate}%)
  Failed: ${m.failedUpdates}
  Optimistic Lock Conflicts: ${m.optimisticLockConflicts} (${conflictRate}%)
  Total Retries: ${m.totalRetries}
  Avg Retries/Update: ${m.avgRetriesPerUpdate.toFixed(2)}
  Max Retries Reached: ${m.maxRetriesReached}
  Retries by Attempt: ${JSON.stringify(m.retriesByAttempt)}
    `.trim();
  }

  /**
   * Reset metrics (useful for testing)
   */
  public reset(): void {
    this.metrics = {
      totalUpdates: 0,
      successfulUpdates: 0,
      failedUpdates: 0,
      optimisticLockConflicts: 0,
      totalRetries: 0,
      retriesByAttempt: {},
      avgRetriesPerUpdate: 0,
      maxRetriesReached: 0
    };
  }

  /**
   * Log metrics to console
   */
  public logMetrics(): void {
    console.log(this.getFormattedMetrics());
  }
}

export default ConcurrencyMetricsService.getInstance();
