import { EventStatus } from '../enums';

/**
 * DTO para representar un evento con odds
 */
export interface EventWithOddsDTO {
  id: string;
  externalId: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  status: EventStatus;
  startTime: Date;
  result?: {
    home: number;
    away: number;
  } | null;
  odds?: {
    home: number;
    draw: number;
    away: number;
    version: number;
    updatedAt: Date;
  } | null;
}

/**
 * Input para ListEvents Use Case
 */
export interface IListEventsInput {
  status?: 'live' | 'upcoming' | 'finished';
}

/**
 * Output de ListEvents Use Case
 */
export interface IListEventsOutput {
  success: boolean;
  count: number;
  events: EventWithOddsDTO[];
}
