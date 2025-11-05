import { z } from 'zod';

// ===== SCHEMAS DEL GENERATOR (Input) =====

export const EventSchema = z.object({
  eventId: z.string().uuid(),
  sport: z.literal('football'),
  league: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  scheduledAt: z.string().datetime(),
  venue: z.string(),
  status: z.enum(['scheduled', 'live', 'finished', 'cancelled']),
});

export const OddsSchema = z.object({
  eventId: z.string().uuid(),
  market: z.enum(['match_winner', 'over_under', 'both_teams_score']),
  selection: z.string(),
  odds: z.number().min(1.01).max(100),
  timestamp: z.string().datetime(),
});

export const FixtureSchema = z.object({
  event: EventSchema,
  odds: z.array(OddsSchema).min(3),
});

export const WeeklyFixturesSchema = z.object({
  generatedAt: z.string().datetime(),
  weekStart: z.string().datetime(),
  weekEnd: z.string().datetime(),
  fixtures: z.array(FixtureSchema),
});

// ===== SCHEMAS INTERNOS (después del pipeline) =====

// Evento mapeado al formato interno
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

// Odds mapeados al formato interno
export const InternalOddsSchema = z.object({
  id: z.string().uuid(),
  eventId: z.string().uuid(),
  market: z.string(),
  selection: z.string(),
  odds: z.number(),
  timestamp: z.string().datetime(),
});

// Payload completo que se firma con JWS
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

// ===== TIPOS TYPESCRIPT =====

export type Event = z.infer<typeof EventSchema>;
export type Odds = z.infer<typeof OddsSchema>;
export type Fixture = z.infer<typeof FixtureSchema>;
export type WeeklyFixtures = z.infer<typeof WeeklyFixturesSchema>;

export type InternalEvent = z.infer<typeof InternalEventSchema>;
export type InternalOdds = z.infer<typeof InternalOddsSchema>;
export type SignedPayload = z.infer<typeof SignedPayloadSchema>;

// ===== RESULTADO DEL PIPELINE =====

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

// ===== JWS TYPES =====

export interface JWSHeader {
  alg: 'RS256';
  typ: 'JWT';
  kid: string;
}

export interface JWSPayload extends SignedPayload {
  iss: string;  // issuer
  iat: number;  // issued at
  exp: number;  // expiration
  jti: string;  // JWT ID (para anti-replay)
}

export interface JWKSKey {
  kty: 'RSA';
  use: 'sig';
  kid: string;
  alg: 'RS256';
  n: string;  // modulus
  e: string;  // exponent
}

export interface JWKS {
  keys: JWKSKey[];
}
