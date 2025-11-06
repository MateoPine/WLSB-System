import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';

/**
 * Servicio de Distributed Lock usando Redis
 * Previene race conditions al actualizar odds
 */
export class DistributedLockService {
  private redis: Redis;
  private lockTTL: number;
  private retryDelay: number;
  private maxRetries: number;
  private keyPrefix: string = 'lock:odds:';

  constructor(redisClient: Redis) {
    this.redis = redisClient;
    this.lockTTL = parseInt(process.env.LOCK_TTL_SECONDS || '10', 10);
    this.retryDelay = parseInt(process.env.LOCK_RETRY_DELAY_MS || '100', 10);
    this.maxRetries = parseInt(process.env.LOCK_MAX_RETRIES || '50', 10);
  }

  /**
   * Adquiere un lock
   * Retorna el lockValue si se adquirió exitosamente, null si no
   */
  async acquire(
    resourceId: string,
    retries: number = this.maxRetries
  ): Promise<string | null> {
    const lockKey = this.keyPrefix + resourceId;
    const lockValue = uuidv4();

    for (let attempt = 0; attempt < retries; attempt++) {
      // Intentar adquirir lock con SET NX (solo si no existe)
      const result = await this.redis.set(
        lockKey,
        lockValue,
        'EX',
        this.lockTTL,
        'NX'
      );

      if (result === 'OK') {
        console.log(`🔒 Lock adquirido: ${resourceId} (attempt ${attempt + 1})`);
        return lockValue;
      }

      // Esperar antes de reintentar
      if (attempt < retries - 1) {
        await this.sleep(this.retryDelay);
      }
    }

    console.warn(`⚠️  No se pudo adquirir lock: ${resourceId} (${retries} intentos)`);
    return null;
  }

  /**
   * Libera un lock
   * Solo libera si el lockValue coincide (previene liberar lock de otro proceso)
   */
  async release(resourceId: string, lockValue: string): Promise<boolean> {
    const lockKey = this.keyPrefix + resourceId;

    try {
      // Verificar que el lock nos pertenece antes de liberarlo
      const currentValue = await this.redis.get(lockKey);

      if (currentValue === lockValue) {
        await this.redis.del(lockKey);
        console.log(`🔓 Lock liberado: ${resourceId}`);
        return true;
      } else {
        console.warn(`⚠️  Lock value mismatch, no se libera: ${resourceId}`);
        return false;
      }
    } catch (error) {
      console.error(`❌ Error liberando lock: ${resourceId}`, error);
      return false;
    }
  }

  /**
   * Ejecuta una función con lock automático
   */
  async withLock<T>(
    resourceId: string,
    callback: () => Promise<T>
  ): Promise<T | null> {
    const lockValue = await this.acquire(resourceId);

    if (!lockValue) {
      console.error(`❌ No se pudo adquirir lock para: ${resourceId}`);
      return null;
    }

    try {
      const result = await callback();
      return result;
    } finally {
      await this.release(resourceId, lockValue);
    }
  }

  /**
   * Verifica si un recurso está lockeado
   */
  async isLocked(resourceId: string): Promise<boolean> {
    const lockKey = this.keyPrefix + resourceId;
    const exists = await this.redis.exists(lockKey);
    return exists === 1;
  }

  /**
   * Fuerza la liberación de un lock (usar solo en emergencias)
   */
  async forceRelease(resourceId: string): Promise<void> {
    const lockKey = this.keyPrefix + resourceId;
    await this.redis.del(lockKey);
    console.log(`⚠️  Force release: ${resourceId}`);
  }

  /**
   * Helper para sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Obtiene configuración
   */
  getConfig() {
    return {
      lockTTL: this.lockTTL,
      retryDelay: this.retryDelay,
      maxRetries: this.maxRetries,
    };
  }
}

export default DistributedLockService;
