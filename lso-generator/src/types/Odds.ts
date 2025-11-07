import { z } from 'zod';

/**
 * Schema for odds on a sports event
 */
export const OddsSchema = z.object({
  eventId: z.string().uuid(),
  market: z.enum(['match_winner', 'over_under', 'both_teams_score']),
  selection: z.string(), // e.g., 'home', 'draw', 'away', 'over_2.5', 'under_2.5', 'yes', 'no'
  odds: z.number().min(1.01).max(100),
  timestamp: z.string().datetime(),
});

/**
 * TypeScript type derived from OddsSchema
 */
export type Odds = z.infer<typeof OddsSchema>;
