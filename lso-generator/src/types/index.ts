/**
 * Central export point for all type definitions
 * Each type is defined in its own file for better organization
 */

// Re-export Event types
export { EventSchema, Event } from './Event';

// Re-export Odds types
export { OddsSchema, Odds } from './Odds';

// Re-export Fixture types
export { FixtureSchema, Fixture } from './Fixture';

// Re-export WeeklyFixtures types
export { WeeklyFixturesSchema, WeeklyFixtures } from './WeeklyFixtures';

// Re-export constants
export { LEAGUES } from './leagues';
