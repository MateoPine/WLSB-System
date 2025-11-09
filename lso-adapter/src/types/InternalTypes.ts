import { z } from 'zod';

/**
 * Internal event schema (after pipeline processing)
 */
export const InternalEventSchema = z.object({
  id: z.string().uuid(),
  sport: z.string(),
  league: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  startTime: z.string().datetime(),
  venue: z.string(),
  status: z.string(),
  source: z.literal('lso-generator'),
  processedAt: z.string().datetime(),
});

/**
 * Internal odds schema (after pipeline processing)
 */
export const InternalOddsSchema = z.object({
  id: z.string().uuid(),
  eventId: z.string().uuid(),
  market: z.string(),
  selection: z.string(),
  odds: z.number(),
  timestamp: z.string().datetime(),
});

/**
 * Signed payload schema for JWS
 */
export const SignedPayloadSchema = z.object({
  events: z.array(InternalEventSchema),
  odds: z.array(InternalOddsSchema),
  metadata: z.object({
    source: z.string(),
    processedAt: z.string().datetime(),
    totalEvents: z.number(),
    totalOdds: z.number(),
  }),
});

/**
 * TypeScript types derived from internal schemas
 */
export type InternalEvent = z.infer<typeof InternalEventSchema>;
export type InternalOdds = z.infer<typeof InternalOddsSchema>;
export type SignedPayload = z.infer<typeof SignedPayloadSchema>;
