import { Transaction } from 'sequelize';
import { Event, Odds, Outbox } from '../models';
import DistributedLockService from './distributedLockService';
import EventFilterService from './EventFilterService';
import { sequelize } from '../config/database';
import { EventStatus } from '../types';

interface InternalEvent {
  id: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  status: EventStatus;
  sport?: string;
  country?: string;
}

interface InternalOdds {
  eventId: string;
  home: number;
  draw: number;
  away: number;
}

/**
 * Servicio para procesar eventos y odds del LSO Adapter
 * Adaptado a los modelos de wlsb-core (snake_case, estructura existente)
 */
export class ProcessingService {
  private outboxEnabled: boolean;
  private lockService: DistributedLockService;

  constructor(lockService: DistributedLockService) {
    this.lockService = lockService;
    this.outboxEnabled = process.env.OUTBOX_ENABLED === 'true';
  }

  /**
   * Procesa un evento individual
   */
  async processEvent(event: InternalEvent): Promise<{
    success: boolean;
    error?: string;
    filtered?: boolean;
  }> {
    // 0. Aplicar filtros ANTES de procesar (REQ7)
    const passesFilters = await EventFilterService.applyEventFilters({
      league: event.league,
      sport: event.sport,
      country: event.country,
    });

    if (!passesFilters) {
      console.log(`🚫 Evento rechazado por filtros: ${event.id} (${event.homeTeam} vs ${event.awayTeam})`);
      return {
        success: true, // No es un error, simplemente no pasó filtros
        filtered: true,
      };
    }

    const transaction = await sequelize.transaction();

    try {
      // 1. Verificar si el evento ya existe usando external_id (idempotencia)
      const existing = await Event.findOne({
        where: { external_id: event.id },
        transaction
      });

      if (existing) {
        console.log(`⚠️  Evento ya existe con external_id: ${event.id}`);
        await transaction.rollback();
        return {
          success: true, // No es error, simplemente ya existía
        };
      }

      // 2. Crear evento (adaptado a modelo wlsb-core)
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

      // 3. Publicar a outbox (audit trail)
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
   * Procesa odds individual con distributed lock
   */
  async processOdds(odd: InternalOdds): Promise<{
    success: boolean;
    error?: string;
    skipped?: boolean;
    reason?: string;
  }> {
    // Usar distributed lock para prevenir race conditions
    const lockResource = `event:${odd.eventId}:odds`;

    const result = await this.lockService.withLock(lockResource, async () => {
      const transaction = await sequelize.transaction();

      try {
        // 1. Buscar el evento interno usando external_id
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

        // 1.1. Verificar si el evento ya finalizó o fue cancelado
        if (event.status === 'finished' || event.status === 'cancelled') {
          console.warn(`🚫 Odds rechazados para evento ${odd.eventId}: Estado=${event.status}. El evento ya no acepta actualizaciones.`);
          await transaction.rollback();
          return {
            success: true,  // No es un error, simplemente se ignora
            skipped: true,
            reason: `Event status is ${event.status}`,
          };
        }

        // 2. Buscar odd existente para este evento (modelo wlsb-core: un odd por evento)
        const existing = await Odds.findOne({
          where: { event_id: event.id },
          transaction,
        });

        if (existing) {
          // Actualizar odd existente con versión optimista
          await existing.update(
            {
              home: odd.home,
              draw: odd.draw,
              away: odd.away,
              version: existing.version + 1,
              updated_at: new Date(),
            },
            { transaction }
          );

          console.log(`🔄 Odds actualizados para evento ${odd.eventId}: 1=${odd.home} X=${odd.draw} 2=${odd.away}`);

          // Publicar a outbox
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
          // Crear nuevo odd
          const created = await Odds.create(
            {
              event_id: event.id,
              home: odd.home,
              draw: odd.draw,
              away: odd.away,
            },
            { transaction }
          );

          console.log(`✅ Odds creados para evento ${odd.eventId}: 1=${odd.home} X=${odd.draw} 2=${odd.away}`);

          // Publicar a outbox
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
   * Procesa eventos en batch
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
   * Procesa odds en batch (con locks individuales)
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
   * Publica evento a outbox para audit trail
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
   * Obtiene estadísticas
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
