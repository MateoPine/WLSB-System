import { OutboxStatus } from '../enums';

/**
 * Interfaz de dominio para Outbox (patrón transactional outbox)
 */
export interface IOutbox {
  id: string;
  aggregate_id: string;
  event_type: string;
  payload: Record<string, any>;
  status: OutboxStatus;
  created_at: Date;
  published_at?: Date;
}

/**
 * Datos para crear un mensaje outbox
 */
export interface ICreateOutbox {
  id?: string;
  aggregate_id?: string;
  aggregateId?: string; // Alias para compatibilidad
  event_type?: string;
  eventType?: string; // Alias para compatibilidad
  payload: Record<string, any>;
  status?: OutboxStatus;
}
