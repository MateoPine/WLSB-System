import redisClient from '../config/redis';
import { Fixture } from '../types/Fixture';

/**
 * Service to deduplicate events using Redis
 */
export class DeduplicationService {
  private ttlDays: number;

  constructor() {
    this.ttlDays = parseInt(process.env.DEDUPE_TTL_DAYS || '7', 10);
  }

  /**
   * Filters duplicate fixtures
   */
  async deduplicate(fixtures: Fixture[]): Promise<{
    unique: Fixture[];
    duplicates: Fixture[];
    stats: {
      total: number;
      unique: number;
      duplicates: number;
    };
  }> {
    const unique: Fixture[] = [];
    const duplicates: Fixture[] = [];

    for (const fixture of fixtures) {
      const isDupe = await redisClient.isDuplicate(fixture.event.eventId);

      if (isDupe) {
        duplicates.push(fixture);
      } else {
        unique.push(fixture);
        await redisClient.markAsProcessed(fixture.event.eventId, this.ttlDays);
      }
    }

    return {
      unique,
      duplicates,
      stats: {
        total: fixtures.length,
        unique: unique.length,
        duplicates: duplicates.length,
      },
    };
  }

  /**
   * Checks whether a specific event is a duplicate
   */
  async isDuplicate(eventId: string): Promise<boolean> {
    return await redisClient.isDuplicate(eventId);
  }

  /**
   * Force-mark an event as processed
   */
  async markAsProcessed(eventId: string): Promise<void> {
    await redisClient.markAsProcessed(eventId, this.ttlDays);
  }

  /**
   * Removes an event from the cache (useful for re-processing)
   */
  async remove(eventId: string): Promise<void> {
    await redisClient.removeEvent(eventId);
  }

  /**
   * Clears all event keys from the cache
   */
  async clearAll(): Promise<void> {
    await redisClient.clearAllEvents();
  }

  /**
   * Gets deduplication statistics
   */
  async getStats(): Promise<{ totalEvents: number; memoryUsed: string }> {
    return await redisClient.getStats();
  }
}

export default new DeduplicationService();
