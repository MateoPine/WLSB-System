import { Transaction } from 'sequelize';
import { Event, Odds, Outbox } from '../models';
import DistributedLockService from './distributedLockService';
import EventFilterService from './EventFilterService';
import ConcurrencyMetricsService from './ConcurrencyMetricsService';
import { sequelize } from '../config/database';
import { retryWithBackoff, isOptimisticLockError, DEFAULT_RETRY_CONFIG } from '../utils/retryWithBackoff';
import { InternalEvent } from '../types/dtos/InternalEvent';
import { InternalOdds } from '../types/dtos/InternalOdds';

/**
 * Service to process events and odds coming from the LSO Adapter
 */
export class ProcessingService {
  private outboxEnabled: boolean;
  private lockService: DistributedLockService;

  constructor(lockService: DistributedLockService) {
    this.lockService = lockService;
    this.outboxEnabled = process.env.OUTBOX_ENABLED === 'true';
  }

  /**
   * Process a single event
   */
  async processEvent(event: InternalEvent): Promise<{
    success: boolean;
    error?: string;
    filtered?: boolean;
  }> {
    // 0. Apply filters BEFORE processing (REQ7)
    const passesFilters = await EventFilterService.applyEventFilters({
      league: event.league,
      sport: event.sport,
      country: event.country,
    });

    if (!passesFilters) {
      console.log(`🚫 Evento rechazado por filtros: ${event.id} (${event.homeTeam} vs ${event.awayTeam})`);
      return {
        success: true,
        filtered: true,
      };
    }

    const transaction = await sequelize.transaction();

    try {
      const existing = await Event.findOne({
        where: { external_id: event.id },
        transaction
      });

      if (existing) {
        console.log(`⚠️  Evento ya existe con external_id: ${event.id}`);
        await transaction.rollback();
        return {
          success: true,
        };
      }

      // 2. Create event
      const created = await Event.create(
        {
          external_id: event.id,
          league: event.league,
          home_team: event.homeTeam,
          away_team: event.awayTeam,
          start_time: new Date(event.startTime),
          status: event.status,
        },
        { transaction }
      );

      console.log(`✅ Evento creado: ${event.id} (${event.homeTeam} vs ${event.awayTeam})`);

      // 3. Publish to outbox
      if (this.outboxEnabled) {
        await this.publishToOutbox(
          {
            aggregate_id: created.id,
            aggregate_type: 'event',
            event_type: 'event.created',
            payload: event,
          },
          transaction
        );
      }

      await transaction.commit();

      return {
        success: true,
      };
    } catch (error) {
      await transaction.rollback();
      console.error(`❌ Error procesando evento ${event.id}:`, error);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process a single odds update using a distributed lock
   */
  async processOdds(odd: InternalOdds): Promise<{
    success: boolean;
    error?: string;
    skipped?: boolean;
    reason?: string;
  }> {
    // 0. Apply odds filters BEFORE processing (REQ7)
    const passesOddsFilters = await EventFilterService.applyOddsFilters({
      home: odd.home,
      draw: odd.draw,
      away: odd.away
    });

    if (!passesOddsFilters) {
      console.log(`🚫 Odds rejected by filters for event: ${odd.eventId} (home=${odd.home}, draw=${odd.draw}, away=${odd.away})`);
      return {
        success: true,
        skipped: true,
        reason: 'Rejected by odds filters (exceeds configured thresholds)'
      };
    }

    const lockResource = `event:${odd.eventId}:odds`;

    const result = await this.lockService.withLock(lockResource, async () => {
      const transaction = await sequelize.transaction();

      try {
        const event = await Event.findOne({
          where: { external_id: odd.eventId },
          transaction
        });

        if (!event) {
          console.warn(`⚠️  Evento no encontrado con external_id: ${odd.eventId}`);
          await transaction.rollback();
          return {
            success: false,
            error: 'Event not found',
          };
        }

        if (event.status === 'finished' || event.status === 'cancelled') {
          console.warn(`🚫 Odds rechazados para evento ${odd.eventId}: Estado=${event.status}. El evento ya no acepta actualizaciones.`);
          await transaction.rollback();
          return {
            success: true,
            skipped: true,
            reason: `Event status is ${event.status}`,
          };
        }

        // 2. Find existing odds for this event
        const existing = await Odds.findOne({
          where: { event_id: event.id },
          transaction,
        });

        if (existing) {
          ConcurrencyMetricsService.recordUpdateAttempt();

          const updateResult = await retryWithBackoff(
            async () => {
              const currentOdds = await Odds.findOne({
                where: { event_id: event.id },
                transaction
              });

              if (!currentOdds) {
                throw new Error('Odds not found during update');
              }

              const [affectedRows] = await Odds.update(
                {
                  home: odd.home,
                  draw: odd.draw,
                  away: odd.away,
                  version: currentOdds.version + 1,
                  updated_at: new Date()
                },
                {
                  where: {
                    event_id: event.id,
                    version: currentOdds.version
                  },
                  transaction
                }
              );

              if (affectedRows === 0) {
                ConcurrencyMetricsService.recordOptimisticLockConflict();
                throw new Error('Stale data: odds were modified by another process');
              }

              return affectedRows;
            },
            isOptimisticLockError,
            DEFAULT_RETRY_CONFIG,
            (attempt, error, delayMs) => {
              console.warn(
                `⚠️  Optimistic lock conflict for event ${odd.eventId}. ` +
                `Retry ${attempt}/${DEFAULT_RETRY_CONFIG.maxRetries} after ${delayMs.toFixed(0)}ms. ` +
                `Error: ${error.message}`
              );
            }
          );

          if (!updateResult.success) {
            ConcurrencyMetricsService.recordFailedUpdate(true);
            console.error(
              `❌ Failed to update odds for event ${odd.eventId} after ${updateResult.attempts} attempts. ` +
              `Error: ${updateResult.error?.message}`
            );
            await transaction.rollback();
            return {
              success: false,
              error: updateResult.error?.message || 'Failed to update odds after retries'
            };
          }

          ConcurrencyMetricsService.recordSuccessfulUpdate(updateResult.attempts);

          if (updateResult.attempts > 1) {
            console.log(
              `🔄 Odds updated for event ${odd.eventId} after ${updateResult.attempts} attempts ` +
              `(${updateResult.totalDelayMs.toFixed(0)}ms total delay): 1=${odd.home} X=${odd.draw} 2=${odd.away}`
            );
          } else {
            console.log(`🔄 Odds updated for event ${odd.eventId}: 1=${odd.home} X=${odd.draw} 2=${odd.away}`);
          }

          if (this.outboxEnabled) {
            await this.publishToOutbox(
              {
                aggregate_id: existing.id,
                aggregate_type: 'odds',
                event_type: 'odds.updated',
                payload: odd,
              },
              transaction
            );
          }
        } else {
          const created = await Odds.create(
            {
              event_id: event.id,
              home: odd.home,
              draw: odd.draw,
              away: odd.away,
            },
            { transaction }
          );

          console.log(`✅ Odds created for event ${odd.eventId}: 1=${odd.home} X=${odd.draw} 2=${odd.away}`);

          if (this.outboxEnabled) {
            await this.publishToOutbox(
              {
                aggregate_id: created.id,
                aggregate_type: 'odds',
                event_type: 'odds.created',
                payload: odd,
              },
              transaction
            );
          }
        }

        await transaction.commit();

        return {
          success: true,
        };
      } catch (error) {
        await transaction.rollback();
        console.error(`❌ Error procesando odd:`, error);

        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    });

    if (!result) {
      return {
        success: false,
        error: 'Failed to acquire lock',
      };
    }

    return result;
  }

  /**
   * Process events in batch
   */
  async processEventsBatch(events: InternalEvent[]): Promise<{
    success: boolean;
    processed: number;
    failed: number;
  }> {
    let processed = 0;
    let failed = 0;

    for (const event of events) {
      const result = await this.processEvent(event);
      if (result.success) {
        processed++;
      } else {
        failed++;
      }
    }

    return {
      success: failed === 0,
      processed,
      failed,
    };
  }

  /**
   * Process odds in batch (with individual locks)
   */
  async processOddsBatch(odds: InternalOdds[]): Promise<{
    success: boolean;
    processed: number;
    failed: number;
  }> {
    let processed = 0;
    let failed = 0;

    for (const odd of odds) {
      const result = await this.processOdds(odd);
      if (result.success) {
        processed++;
      } else {
        failed++;
      }
    }

    return {
      success: failed === 0,
      processed,
      failed,
    };
  }

  /**
   * Publish an event to the outbox for audit trail
   */
  private async publishToOutbox(
    data: {
      aggregate_id: string;
      aggregate_type: 'event' | 'odds';
      event_type: string;
      payload: any;
    },
    transaction: Transaction
  ): Promise<void> {
    await Outbox.create(
      {
        aggregate_id: data.aggregate_id,
        event_type: data.event_type,
        payload: JSON.stringify(data.payload),
        published_at: null,
      },
      { transaction }
    );

    console.log(`📦 Outbox: ${data.event_type} (${data.aggregate_id})`);
  }

  /**
   * Get service statistics
   */
  async getStats() {
    const totalEvents = await Event.count();
    const totalOdds = await Odds.count();
    const unpublishedOutbox = await Outbox.count({
      where: { published_at: null },
    });

    return {
      totalEvents,
      totalOdds,
      unpublishedOutbox,
    };
  }
}

export default ProcessingService;
