import { InternalEvent, InternalOdds } from './InternalTypes';

/**
 * Result of the adapter pipeline processing
 */
export interface PipelineResult {
  valid: boolean;
  events: InternalEvent[];
  odds: InternalOdds[];
  errors: string[];
  warnings: string[];
  stats: {
    totalInput: number;
    duplicatesRemoved: number;
    validEvents: number;
    totalOdds: number;
  };
}
