/**
 * Input to generate weekly report
 */
export interface GenerateWeeklyReportInput {
  weekStart?: Date; // If not provided, uses current week start
  weekEnd?: Date;   // If not provided, uses current week end
}

/**
 * Metrics by league
 */
export interface LeagueMetrics {
  league: string;
  totalBets: number;
  totalStaked: number;
  totalPaidOut: number;
  profitLoss: number;
}

/**
 * Metrics by sport
 */
export interface SportMetrics {
  sport: string;
  totalBets: number;
  totalStaked: number;
  totalPaidOut: number;
  profitLoss: number;
}

/**
 * Top event by volume
 */
export interface TopEvent {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  totalBets: number;
  totalStaked: number;
}

/**
 * Weekly report output
 */
export interface WeeklyReportOutput {
  success: boolean;
  report?: {
    id: string;
    weekStart: Date;
    weekEnd: Date;
    summary: {
      totalEvents: number;
      totalBets: number;
      totalStaked: number;
      totalPaidOut: number;
      profitLoss: number;
    };
    metricsByLeague: Record<string, LeagueMetrics>;
    metricsBySport: Record<string, SportMetrics>;
    topEvents: TopEvent[];
    filterStats: {
      activeFilters: number;
      byType: Record<string, number>;
    };
  };
  error?: string;
}
