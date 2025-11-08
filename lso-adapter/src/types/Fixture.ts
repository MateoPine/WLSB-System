import { z } from 'zod';
import { EventSchema } from './Event';
import { OddsSchema } from './Odds';

/**
 * Schema for a complete fixture (event + odds)
 */
export const FixtureSchema = z.object({
  event: EventSchema,
  odds: z.array(OddsSchema).min(3),
});

/**
 * TypeScript type derived from FixtureSchema
 */
export type Fixture = z.infer<typeof FixtureSchema>;
