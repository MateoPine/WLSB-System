import { z } from 'zod';

/**
 * Schema for a sports event
 */
export const EventSchema = z.object({
  eventId: z.string().uuid(),
  sport: z.literal('football'),
  league: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  scheduledAt: z.string().datetime(),
  venue: z.string(),
  status: z.enum(['scheduled', 'live', 'finished', 'cancelled']).default('scheduled'),
});

/**
 * TypeScript type derived from EventSchema
 */
export type Event = z.infer<typeof EventSchema>;
