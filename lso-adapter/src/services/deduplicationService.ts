import redisClient from '../config/redis';
import { Fixture } from '../types';

/**
 * Servicio para deduplicar eventos usando Redis
 */
export class DeduplicationService {
  private ttlDays: number;

  constructor() {
    this.ttlDays = parseInt(process.env.DEDUPE_TTL_DAYS || '7', 10);
  }

  /**
   * Filtra fixtures duplicados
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
        // Marcar como procesado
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
   * Verifica si un evento específico es duplicado
   */
  async isDuplicate(eventId: string): Promise<boolean> {
    return await redisClient.isDuplicate(eventId);
  }

  /**
   * Fuerza el marcado de un evento como procesado
   */
  async markAsProcessed(eventId: string): Promise<void> {
    await redisClient.markAsProcessed(eventId, this.ttlDays);
  }

  /**
   * Elimina un evento del cache (útil para re-procesar)
   */
  async remove(eventId: string): Promise<void> {
    await redisClient.removeEvent(eventId);
  }

  /**
   * Limpia todos los eventos del cache
   */
  async clearAll(): Promise<void> {
    await redisClient.clearAllEvents();
  }

  /**
   * Obtiene estadísticas de deduplicación
   */
  async getStats(): Promise<{ totalEvents: number; memoryUsed: string }> {
    return await redisClient.getStats();
  }
}

export default new DeduplicationService();
