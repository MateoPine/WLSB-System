import { z } from 'zod';

// Schema para un evento de FÚTBOL únicamente
export const EventSchema = z.object({
  eventId: z.string().uuid(),
  sport: z.literal('football'), // Solo fútbol
  league: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  scheduledAt: z.string().datetime(),
  venue: z.string(),
  status: z.enum(['scheduled', 'live', 'finished', 'cancelled']).default('scheduled'),
});

// Schema para odds de un evento
export const OddsSchema = z.object({
  eventId: z.string().uuid(),
  market: z.enum(['match_winner', 'over_under', 'both_teams_score']),
  selection: z.string(), // e.g., 'home', 'draw', 'away', 'over_2.5', 'under_2.5', 'yes', 'no'
  odds: z.number().min(1.01).max(100),
  timestamp: z.string().datetime(),
});

// Schema para el fixture completo (evento + odds)
export const FixtureSchema = z.object({
  event: EventSchema,
  odds: z.array(OddsSchema).min(3), // Al menos 3 mercados por evento
});

// Schema para la colección semanal de fixtures
export const WeeklyFixturesSchema = z.object({
  generatedAt: z.string().datetime(),
  weekStart: z.string().datetime(),
  weekEnd: z.string().datetime(),
  fixtures: z.array(FixtureSchema),
});

// Tipos TypeScript derivados de los schemas
export type Event = z.infer<typeof EventSchema>;
export type Odds = z.infer<typeof OddsSchema>;
export type Fixture = z.infer<typeof FixtureSchema>;
export type WeeklyFixtures = z.infer<typeof WeeklyFixturesSchema>;

// Constantes - SOLO FÚTBOL
export const LEAGUES = [
  'Premier League',
  'La Liga',
  'Serie A',
  'Bundesliga',
  'Ligue 1',
  'Liga Profesional Argentina',
  'Brasileirão',
  'Eredivisie',
  'Primeira Liga',
  'Champions League'
] as const;

// Equipos reales por liga (algunos ejemplos)
export const TEAMS_BY_LEAGUE = {
  'Premier League': [
    'Manchester United', 'Liverpool', 'Chelsea', 'Arsenal', 'Manchester City',
    'Tottenham', 'Newcastle', 'Brighton', 'Aston Villa', 'West Ham'
  ],
  'La Liga': [
    'Real Madrid', 'Barcelona', 'Atlético Madrid', 'Sevilla', 'Real Betis',
    'Villarreal', 'Athletic Bilbao', 'Real Sociedad', 'Valencia', 'Getafe'
  ],
  'Serie A': [
    'Juventus', 'Inter Milan', 'AC Milan', 'Napoli', 'Roma',
    'Lazio', 'Atalanta', 'Fiorentina', 'Torino', 'Bologna'
  ],
  'Bundesliga': [
    'Bayern Munich', 'Borussia Dortmund', 'RB Leipzig', 'Bayer Leverkusen',
    'Union Berlin', 'Freiburg', 'Eintracht Frankfurt', 'Wolfsburg', 'Mainz', 'Hoffenheim'
  ],
  'Ligue 1': [
    'PSG', 'Marseille', 'Lyon', 'Monaco', 'Lille',
    'Nice', 'Lens', 'Rennes', 'Nantes', 'Strasbourg'
  ]
} as const;

// Mercados de apuestas para fútbol
export const MARKETS = {
  match_winner: ['home', 'draw', 'away'],
  over_under: ['over_2.5', 'under_2.5'],
  both_teams_score: ['yes', 'no'],
} as const;
