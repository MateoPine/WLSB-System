import { EventStatus } from '../enums';

/**
 * Interfaz de dominio para Evento deportivo
 */
export interface IEvent {
  id: string;
  name: string;
  description?: string;
  status: EventStatus;
  start_time: Date;
  end_time?: Date;
  created_at: Date;
}

/**
 * Datos para crear un evento
 */
export interface ICreateEvent {
  id?: string;
  name: string;
  description?: string;
  status?: EventStatus;
  start_time: Date;
  end_time?: Date;
}

/**
 * Datos para actualizar un evento
 */
export interface IUpdateEvent {
  name?: string;
  description?: string;
  status?: EventStatus;
  start_time?: Date;
  end_time?: Date;
}
