import { z } from 'zod';
import { OddsSchema } from './Odds';

/**
 * Schema for odds updates from LSO Generator
 */
export const OddsUpdateSchema = z.object({
  type: z.literal('odds_update'),
  generatedAt: z.string().datetime(),
  updateNumber: z.number(),
  liveMatchesCount: z.number(),
  odds: z.array(OddsSchema),
});

/**
 * TypeScript type derived from OddsUpdateSchema
 */
export type OddsUpdate = z.infer<typeof OddsUpdateSchema>;
