import { EventStatus } from '../enums';

/**
 * Internal event structure received from LSO Adapter
 */
export interface InternalEvent {
  id: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  status: EventStatus;
  sport?: string;
  country?: string;
}
