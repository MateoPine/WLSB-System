import { z } from 'zod';
import { WeeklyFixturesSchema } from './WeeklyFixtures';
import { OddsUpdateSchema } from './OddsUpdate';

/**
 * Union schema for LSO Generator input (fixtures OR odds updates)
 */
export const LSOInputSchema = z.union([
  WeeklyFixturesSchema,
  OddsUpdateSchema,
]);

/**
 * TypeScript type derived from LSOInputSchema
 */
export type LSOInput = z.infer<typeof LSOInputSchema>;
