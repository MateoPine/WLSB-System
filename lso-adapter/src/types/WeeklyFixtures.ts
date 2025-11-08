import { z } from 'zod';
import { FixtureSchema } from './Fixture';

/**
 * Schema for a weekly collection of fixtures from LSO Generator
 */
export const WeeklyFixturesSchema = z.object({
  generatedAt: z.string().datetime(),
  weekStart: z.string().datetime(),
  weekEnd: z.string().datetime(),
  fixtures: z.array(FixtureSchema),
});

/**
 * TypeScript type derived from WeeklyFixturesSchema
 */
export type WeeklyFixtures = z.infer<typeof WeeklyFixturesSchema>;
