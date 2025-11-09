import rabbitmqClient from '../config/rabbitmq';
import { InternalEvent, InternalOdds } from '../types/InternalTypes';
import jwsService from './jwsService';

/**
 * Service to publish events and odds to RabbitMQ
 */
export class PublisherService {
  /**
   * Publishes events with priority 5
   * Each event is signed individually with its own JTI
   */
  async publishEvents(events: InternalEvent[]): Promise<number> {
    console.log(`\n📤 Publishing ${events.length} events...`);
    let published = 0;

    for (const event of events) {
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
        5 
      );

      if (success) {
        published++;
        console.log(`   ✅ Event published: ${event.id} (${event.homeTeam} vs ${event.awayTeam})`);
      } else {
        console.error(`   ❌ Error publishing event: ${event.id}`);
      }
    }

    console.log(`📊 Events published: ${published}/${events.length}`);
    return published;
  }

  /**
   * Publishes odds with priority 10
   * Each odd is signed individually with its own JTI
   */
  async publishOdds(odds: InternalOdds[]): Promise<number> {
    console.log(`\n📤 Publishing ${odds.length} odds...`);
    let published = 0;

    for (const odd of odds) {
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
        10
      );

      if (success) {
        published++;
        if (published % 10 === 0 || published === odds.length) {
          console.log(`   📊 Odds published: ${published}/${odds.length}`);
        }
      } else {
        console.error(`   ❌ Error publishing odd: ${odd.id}`);
      }
    }

    console.log(`✅ Total odds published: ${published}/${odds.length}`);
    return published;
  }

  /**
   * Publishes events AND odds in batch
   */
  async publishAll(
    events: InternalEvent[],
    odds: InternalOdds[]
  ): Promise<{
    eventsPublished: number;
    oddsPublished: number;
    total: number;
  }> {
    console.log('\n📡 Publishing to RabbitMQ...');
    console.log(`   Events: ${events.length}`);
    console.log(`   Odds: ${odds.length}`);

    const startTime = Date.now();

    const eventsPublished = await this.publishEvents(events);

    const oddsPublished = await this.publishOdds(odds);

    const duration = Date.now() - startTime;
    const total = eventsPublished + oddsPublished;

  console.log('\n✨ Publish completed');
  console.log(`   Duration: ${duration}ms`);
  console.log(`   Total messages: ${total}`);
  console.log(`   Throughput: ${(total / (duration / 1000)).toFixed(0)} msg/s`);

    return {
      eventsPublished,
      oddsPublished,
      total,
    };
  }

  /**
   * Publishes a single updated odd (for the cron job)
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
   * Gets statistics for the queue
   */
  async getQueueStats() {
    return await rabbitmqClient.getQueueStats();
  }
}

export default new PublisherService();
