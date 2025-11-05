import { WeeklyFixtures, WeeklyFixturesSchema, Fixture } from '../types';
import { ZodError } from 'zod';

/**
 * Servicio para validar fixtures del Generator
 */
export class ValidationService {
  /**
   * Valida la estructura completa de fixtures
   */
  validate(data: unknown): {
    valid: boolean;
    fixtures: WeeklyFixtures | null;
    errors: string[];
  } {
    const errors: string[] = [];

    try {
      // Validar con Zod schema
      const fixtures = WeeklyFixturesSchema.parse(data);

      // Validaciones adicionales
      const additionalErrors = this.validateBusinessRules(fixtures);
      errors.push(...additionalErrors);

      return {
        valid: errors.length === 0,
        fixtures,
        errors,
      };
    } catch (error) {
      if (error instanceof ZodError) {
        error.errors.forEach((err) => {
          errors.push(`${err.path.join('.')}: ${err.message}`);
        });
      } else if (error instanceof Error) {
        errors.push(error.message);
      }

      return {
        valid: false,
        fixtures: null,
        errors,
      };
    }
  }

  /**
   * Valida reglas de negocio adicionales
   */
  private validateBusinessRules(fixtures: WeeklyFixtures): string[] {
    const errors: string[] = [];

    // 1. Verificar que haya fixtures
    if (fixtures.fixtures.length === 0) {
      errors.push('No fixtures to process');
    }

    // 2. Verificar fechas coherentes
    const weekStart = new Date(fixtures.weekStart);
    const weekEnd = new Date(fixtures.weekEnd);
    
    if (weekEnd <= weekStart) {
      errors.push('weekEnd must be after weekStart');
    }

    // 3. Validar cada fixture
    fixtures.fixtures.forEach((fixture, index) => {
      const fixtureErrors = this.validateFixture(fixture, index);
      errors.push(...fixtureErrors);
    });

    return errors;
  }

  /**
   * Valida un fixture individual
   */
  private validateFixture(fixture: Fixture, index: number): string[] {
    const errors: string[] = [];
    const prefix = `fixtures[${index}]`;

    // 1. Verificar que sea fútbol
    if (fixture.event.sport !== 'football') {
      errors.push(`${prefix}: Only football is supported (got ${fixture.event.sport})`);
    }

    // 2. Verificar odds mínimos
    if (fixture.odds.length < 3) {
      errors.push(`${prefix}: Minimum 3 odds required (got ${fixture.odds.length})`);
    }

    // 3. Verificar que todos los odds pertenezcan al mismo evento
    const mismatchedOdds = fixture.odds.filter(
      (odd) => odd.eventId !== fixture.event.eventId
    );

    if (mismatchedOdds.length > 0) {
      errors.push(
        `${prefix}: ${mismatchedOdds.length} odds have mismatched eventId`
      );
    }

    // 4. Verificar que la fecha del evento sea futura
    const scheduledAt = new Date(fixture.event.scheduledAt);
    const now = new Date();

    if (scheduledAt < now) {
      errors.push(`${prefix}: Event scheduled in the past`);
    }

    // 5. Verificar que no haya equipos duplicados
    if (fixture.event.homeTeam === fixture.event.awayTeam) {
      errors.push(`${prefix}: homeTeam and awayTeam cannot be the same`);
    }

    return errors;
  }

  /**
   * Valida formato de UUID
   */
  isValidUUID(uuid: string): boolean {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }
}

export default new ValidationService();
