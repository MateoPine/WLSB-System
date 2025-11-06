import rabbitmqClient from '../config/rabbitmq';
import { InternalEvent, InternalOdds } from '../types';
import jwsService from './jwsService';

/**
 * Servicio para publicar eventos y odds a RabbitMQ
 */
export class PublisherService {
  /**
   * Publica eventos con prioridad 5
   * Cada evento se firma individualmente con su propio JTI
   */
  async publishEvents(events: InternalEvent[]): Promise<number> {
    console.log(`\n📤 Publicando ${events.length} eventos...`);
    let published = 0;

    for (const event of events) {
      // Crear payload para firmar (con un solo evento)
      const payload = {
        events: [event],
        odds: [],
        metadata: {
          source: 'lso-adapter',
          processedAt: new Date().toISOString(),
          totalEvents: 1,
          totalOdds: 0,
        },
      };
      
      // Firmar el payload
      const jws = await jwsService.sign(payload);
      
      const message = {
        type: 'event',
        data: event,
        jws: jws,
        timestamp: new Date().toISOString(),
      };

      const success = await rabbitmqClient.publish(
        'lso.events.new',
        message,
        5 // Prioridad: 5
      );

      if (success) {
        published++;
        console.log(`   ✅ Evento publicado: ${event.id} (${event.homeTeam} vs ${event.awayTeam})`);
      } else {
        console.error(`   ❌ Error publicando evento: ${event.id}`);
      }
    }

    console.log(`📊 Eventos publicados: ${published}/${events.length}`);
    return published;
  }

  /**
   * Publica odds con prioridad 10
   * Cada odd se firma individualmente con su propio JTI
   */
  async publishOdds(odds: InternalOdds[]): Promise<number> {
    console.log(`\n📤 Publicando ${odds.length} odds...`);
    let published = 0;

    for (const odd of odds) {
      // Crear payload para firmar (con un solo odd)
      const payload = {
        events: [],
        odds: [odd],
        metadata: {
          source: 'lso-adapter',
          processedAt: new Date().toISOString(),
          totalEvents: 0,
          totalOdds: 1,
        },
      };
      
      // Firmar el payload
      const jws = await jwsService.sign(payload);
      
      const message = {
        type: 'odds',
        data: odd,
        jws: jws,
        timestamp: new Date().toISOString(),
      };

      const success = await rabbitmqClient.publish(
        'lso.odds.update',
        message,
        10 // Prioridad: 10 (más alta que eventos)
      );

      if (success) {
        published++;
        // Log menos verboso para odds (son muchos)
        if (published % 10 === 0 || published === odds.length) {
          console.log(`   📊 Odds publicados: ${published}/${odds.length}`);
        }
      } else {
        console.error(`   ❌ Error publicando odd: ${odd.id}`);
      }
    }

    console.log(`✅ Total odds publicados: ${published}/${odds.length}`);
    return published;
  }

  /**
   * Publica eventos Y odds en batch
   */
  async publishAll(
    events: InternalEvent[],
    odds: InternalOdds[]
  ): Promise<{
    eventsPublished: number;
    oddsPublished: number;
    total: number;
  }> {
    console.log('\n📡 Publicando a RabbitMQ...');
    console.log(`   Eventos: ${events.length}`);
    console.log(`   Odds: ${odds.length}`);

    const startTime = Date.now();

    // Publicar eventos (prioridad 5) - cada uno con su propio JWS
    const eventsPublished = await this.publishEvents(events);

    // Publicar odds (prioridad 10) - cada uno con su propio JWS
    const oddsPublished = await this.publishOdds(odds);

    const duration = Date.now() - startTime;
    const total = eventsPublished + oddsPublished;

    console.log('\n✨ Publicación completada');
    console.log(`   Duración: ${duration}ms`);
    console.log(`   Total mensajes: ${total}`);
    console.log(`   Velocidad: ${(total / (duration / 1000)).toFixed(0)} msg/s`);

    return {
      eventsPublished,
      oddsPublished,
      total,
    };
  }

  /**
   * Publica un solo odd actualizado (para el cron job)
   */
  async publishSingleOdd(odd: InternalOdds, jws: string): Promise<boolean> {
    const message = {
      type: 'odds_update',
      data: odd,
      jws: jws,
      timestamp: new Date().toISOString(),
    };

    return await rabbitmqClient.publish('lso.odds.update', message, 10);
  }

  /**
   * Obtiene estadísticas de la queue
   */
  async getQueueStats() {
    return await rabbitmqClient.getQueueStats();
  }
}

export default new PublisherService();
