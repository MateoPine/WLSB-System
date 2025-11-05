import { LSOInput, LSOInputSchema, WeeklyFixtures, OddsUpdate, Fixture } from '../types';
import { ZodError } from 'zod';

/**
 * Servicio para validar fixtures del Generator O odds updates
 */
export class ValidationService {
  /**
   * Valida fixtures O odds updates
   */
  validate(data: unknown): {
    valid: boolean;
    input: LSOInput | null;
    type: 'fixtures' | 'odds_update' | null;
    errors: string[];
  } {
    const errors: string[] = [];

    try {
      // Validar con el union schema
      const input = LSOInputSchema.parse(data);

      // Determinar tipo
      let type: 'fixtures' | 'odds_update' | null = null;
      
      if ('fixtures' in input) {
        type = 'fixtures';
        // Validaciones adicionales para fixtures
        const additionalErrors = this.validateFixtures(input as WeeklyFixtures);
        errors.push(...additionalErrors);
      } else if ('type' in input && input.type === 'odds_update') {
        type = 'odds_update';
        // Validaciones adicionales para odds updates
        const additionalErrors = this.validateOddsUpdate(input as OddsUpdate);
        errors.push(...additionalErrors);
      }

      return {
        valid: errors.length === 0,
        input,
        type,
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
        input: null,
        type: null,
        errors,
      };
    }
  }

  /**
   * Validaciones específicas para fixtures
   */
  private validateFixtures(fixtures: WeeklyFixtures): string[] {
    const errors: string[] = [];
    
    if (fixtures.fixtures.length === 0) {
      errors.push('No fixtures to process');
    }

    // Verificar fechas coherentes
    const weekStart = new Date(fixtures.weekStart);
    const weekEnd = new Date(fixtures.weekEnd);
    
    if (weekEnd <= weekStart) {
      errors.push('weekEnd must be after weekStart');
    }

    // Validar cada fixture
    fixtures.fixtures.forEach((fixture, index) => {
      const fixtureErrors = this.validateFixture(fixture, index);
      errors.push(...fixtureErrors);
    });

    return errors;
  }

  /**
   * Validaciones específicas para odds updates
   */
  private validateOddsUpdate(update: OddsUpdate): string[] {
    const errors: string[] = [];

    if (update.odds.length === 0) {
      errors.push('No odds to process');
    }

    // Validar estructura de odds
    update.odds.forEach((odd, index) => {
      if (odd.odds < 1.01 || odd.odds > 100) {
        errors.push(`odds[${index}]: Invalid odds value ${odd.odds}`);
      }
    });

    return errors;
  }

  /**
   * Valida un fixture individual
   */
  private validateFixture(fixture: Fixture, index: number): string[] {
    const errors: string[] = [];
    const prefix = `fixtures[${index}]`;

    // Verificar que sea fútbol
    if (fixture.event.sport !== 'football') {
      errors.push(`${prefix}: Only football is supported (got ${fixture.event.sport})`);
    }

    // Verificar odds mínimos
    if (fixture.odds.length < 3) {
      errors.push(`${prefix}: Minimum 3 odds required (got ${fixture.odds.length})`);
    }

    // Verificar que todos los odds pertenezcan al mismo evento
    const mismatchedOdds = fixture.odds.filter(
      (odd) => odd.eventId !== fixture.event.eventId
    );

    if (mismatchedOdds.length > 0) {
      errors.push(`${prefix}: ${mismatchedOdds.length} odds have mismatched eventId`);
    }

    // Verificar que la fecha del evento sea futura
    const scheduledAt = new Date(fixture.event.scheduledAt);
    const now = new Date();

    if (scheduledAt < now) {
      errors.push(`${prefix}: Event scheduled in the past`);
    }

    // Verificar que no haya equipos duplicados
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
