import Redis from 'ioredis';

/**
 * Servicio para prevenir ataques de replay
 * Usa Redis para trackear JTIs procesados
 */
export class AntiReplayService {
  private redis: Redis;
  private ttlSeconds: number;
  private keyPrefix: string = 'jti:lso-adapter:';

  constructor(redisClient: Redis) {
    this.redis = redisClient;
    this.ttlSeconds = parseInt(process.env.ANTI_REPLAY_TTL_SECONDS || '3600', 10);
  }

  /**
   * Verifica si un JTI ya fue procesado
   */
  async isProcessed(jti: string): Promise<boolean> {
    const key = this.keyPrefix + jti;
    const exists = await this.redis.exists(key);
    return exists === 1;
  }

  /**
   * Marca un JTI como procesado
   */
  async markAsProcessed(jti: string): Promise<void> {
    const key = this.keyPrefix + jti;
    await this.redis.setex(key, this.ttlSeconds, '1');
    console.log(`🔒 JTI marcado como procesado: ${jti}`);
  }

  /**
   * Verifica y marca en una sola operación
   * Retorna true si es NUEVO (puede procesarse)
   * Retorna false si es DUPLICADO (replay attack)
   */
  async checkAndMark(jti: string): Promise<{
    isNew: boolean;
    reason?: string;
  }> {
    const alreadyProcessed = await this.isProcessed(jti);

    if (alreadyProcessed) {
      console.warn(`⚠️  Replay attack detectado: ${jti}`);
      return {
        isNew: false,
        reason: 'JTI already processed',
      };
    }

    await this.markAsProcessed(jti);

    return {
      isNew: true,
    };
  }

  /**
   * Obtiene estadísticas
   */
  getTTL(): number {
    return this.ttlSeconds;
  }

  /**
   * Limpia un JTI específico (útil para testing)
   */
  async clear(jti: string): Promise<void> {
    const key = this.keyPrefix + jti;
    await this.redis.del(key);
  }
}

export default AntiReplayService;
