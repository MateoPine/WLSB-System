import { EventFilter } from '../models/EventFilter';

export interface FilterableEvent {
  league?: string;
  sport?: string;
  country?: string;
}

export interface FilterableOdds {
  home: number;
  draw: number;
  away: number;
}

export class EventFilterService {
  private static instance: EventFilterService;
  private activeFilters: Map<string, Set<string>> = new Map();
  private oddsMaxValue: number = 6; // Default value
  private oddsMaxMultiplication: number = 20; // Default value
  private lastRefresh: Date = new Date(0);
  private readonly CACHE_TTL_MS = 60000; // 1 minuto

  private constructor() {}

  public static getInstance(): EventFilterService {
    if (!EventFilterService.instance) {
      EventFilterService.instance = new EventFilterService();
    }
    return EventFilterService.instance;
  }

  /**
   * Carga filtros activos desde la base de datos
   */
  private async loadActiveFilters(): Promise<void> {
    const now = new Date();
    
    // Si el cache es válido, no recargar
    if (now.getTime() - this.lastRefresh.getTime() < this.CACHE_TTL_MS) {
      return;
    }

    const filters = await EventFilter.findAll({
      where: { isActive: true },
    });

    // Limpiar y recargar
    this.activeFilters.clear();
    
    for (const filter of filters) {
      // Handle odds configuration filters
      if (filter.filterType === 'odds_max_value') {
        this.oddsMaxValue = parseFloat(filter.filterValue);
        console.log(`[EventFilterService] Loaded odds_max_value: ${this.oddsMaxValue}`);
        continue;
      }
      
      if (filter.filterType === 'odds_max_multiplication') {
        this.oddsMaxMultiplication = parseFloat(filter.filterValue);
        console.log(`[EventFilterService] Loaded odds_max_multiplication: ${this.oddsMaxMultiplication}`);
        continue;
      }

      // Handle regular filters (league, sport, country)
      if (!this.activeFilters.has(filter.filterType)) {
        this.activeFilters.set(filter.filterType, new Set());
      }
      this.activeFilters.get(filter.filterType)!.add(filter.filterValue.toLowerCase());
    }

    this.lastRefresh = now;
    
    console.log('[EventFilterService] Loaded active filters:', {
      leagues: this.activeFilters.get('league')?.size || 0,
      sports: this.activeFilters.get('sport')?.size || 0,
      countries: this.activeFilters.get('country')?.size || 0,
      oddsMaxValue: this.oddsMaxValue,
      oddsMaxMultiplication: this.oddsMaxMultiplication
    });
  }

  /**
   * Aplica filtros REQ7: Evento pasa si cumple AL MENOS UN filtro activo de cada tipo
   * Si no hay filtros activos de un tipo, ese criterio se considera "pasa"
   */
  public async applyEventFilters(event: FilterableEvent): Promise<boolean> {
    await this.loadActiveFilters();

    // Si no hay ningún filtro activo, aceptar todo
    if (this.activeFilters.size === 0) {
      return true;
    }

    // Verificar cada tipo de filtro
    const checks: boolean[] = [];

    // 1. League filter
    if (this.activeFilters.has('league') && this.activeFilters.get('league')!.size > 0) {
      if (!event.league) {
        checks.push(false); // Sin liga y hay filtros de liga = rechazar
      } else {
        const leagueLower = event.league.toLowerCase();
        checks.push(this.activeFilters.get('league')!.has(leagueLower));
      }
    }

    // 2. Sport filter
    if (this.activeFilters.has('sport') && this.activeFilters.get('sport')!.size > 0) {
      if (!event.sport) {
        checks.push(false); // Sin deporte y hay filtros de deporte = rechazar
      } else {
        const sportLower = event.sport.toLowerCase();
        checks.push(this.activeFilters.get('sport')!.has(sportLower));
      }
    }

    // 3. Country filter
    if (this.activeFilters.has('country') && this.activeFilters.get('country')!.size > 0) {
      if (!event.country) {
        checks.push(false); // Sin país y hay filtros de país = rechazar
      } else {
        const countryLower = event.country.toLowerCase();
        checks.push(this.activeFilters.get('country')!.has(countryLower));
      }
    }

    // Si no se evaluó ningún criterio (no hay filtros activos), aceptar
    if (checks.length === 0) {
      return true;
    }

    // Debe pasar TODOS los criterios evaluados
    return checks.every(check => check === true);
  }

  /**
   * Apply odds filters (REQ7):
   * - Reject if any individual odd > configured max value (default 6)
   * - Reject if multiplication of odds > configured max (default 20)
   * 
   * Configuration is loaded from database (event_filters table):
   * - filterType: 'odds_max_value', filterValue: '6'
   * - filterType: 'odds_max_multiplication', filterValue: '20'
   */
  public async applyOddsFilters(odds: FilterableOdds): Promise<boolean> {
    await this.loadActiveFilters();

    const { home, draw, away } = odds;

    // 1. Check if any individual odd > configured max
    if (home > this.oddsMaxValue || draw > this.oddsMaxValue || away > this.oddsMaxValue) {
      console.log(`🚫 Odds rejected: Individual odd > ${this.oddsMaxValue} (home=${home}, draw=${draw}, away=${away})`);
      return false;
    }

    // 2. Check if multiplication > configured max
    const multiplication = home * draw * away;
    if (multiplication > this.oddsMaxMultiplication) {
      console.log(`🚫 Odds rejected: Multiplication > ${this.oddsMaxMultiplication} (${home} × ${draw} × ${away} = ${multiplication.toFixed(2)})`);
      return false;
    }

    return true;
  }

  /**
   * Fuerza recarga de filtros (útil para testing)
   */
  public async refresh(): Promise<void> {
    this.lastRefresh = new Date(0);
    await this.loadActiveFilters();
  }

  /**
   * Obtiene estadísticas de filtros activos
   */
  public async getStats(): Promise<{
    totalActive: number;
    byType: Record<string, number>;
  }> {
    await this.loadActiveFilters();
    
    const byType: Record<string, number> = {};
    let totalActive = 0;
    
    for (const [type, values] of this.activeFilters.entries()) {
      byType[type] = values.size;
      totalActive += values.size;
    }
    
    return { totalActive, byType };
  }
}

export default EventFilterService.getInstance();
