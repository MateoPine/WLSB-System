import { sequelize } from '../config/database';
import WeeklyReport from '../models/WeeklyReport';
import Event from '../models/Event';
import Bet from '../models/Bet';
import EventFilterService from './EventFilterService';
import OutboxRepository from '../repositories/OutboxRepository';
import { QueryTypes, Op } from 'sequelize';
import {
  GenerateWeeklyReportInput,
  LeagueMetrics,
  SportMetrics,
  TopEvent,
  WeeklyReportOutput
} from '../types/dtos/weeklyReport.dto';

/**
 * Service to generate weekly reports
 *
 * Responsibilities:
 * - Execute aggregated queries for metrics
 * - Calculate profit/loss by league/sport
 * - Identify top events
 * - Save report to database
 * - Publish event for notification-service
 */
export class WeeklyReportService {

  /**
   * Calculate the start and end of the current week (Monday to Sunday)
   */
  private getWeekBounds(weekStart?: Date, weekEnd?: Date): { start: Date; end: Date } {
    if (weekStart && weekEnd) {
      return { start: weekStart, end: weekEnd };
    }

    const now = new Date();

    // Start of week (Monday)
    const dayOfWeek = now.getDay();
    const diffToMonday = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    // End of week (Sunday)
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return { start: monday, end: sunday };
  }

  /**
   * Generate weekly report with aggregated metrics
   */
  async generateWeeklyReport(input: GenerateWeeklyReportInput, userId: string): Promise<WeeklyReportOutput> {
    try {
      const { start: weekStart, end: weekEnd } = this.getWeekBounds(input.weekStart, input.weekEnd);

      console.log(`[WeeklyReport] Generating report for ${weekStart.toISOString()} to ${weekEnd.toISOString()}`);

      const transaction = await sequelize.transaction();

      try {
        const totalEvents = await Event.count({
          where: {
            status: 'finished',
            created_at: {
              [Op.between]: [weekStart, weekEnd]
            }
          },
          transaction
        });

        const betAggregates: any = await Bet.findOne({
          attributes: [
            [sequelize.fn('COUNT', sequelize.col('id')), 'totalBets'],
            [sequelize.fn('SUM', sequelize.col('amount')), 'totalStaked'],
            [sequelize.fn('SUM',
              sequelize.literal(`CASE WHEN status = 'won' THEN potential_win ELSE 0 END`)
            ), 'totalPaidOut']
          ],
          where: {
            placed_at: {
              [Op.between]: [weekStart, weekEnd]
            }
          },
          raw: true,
          transaction
        });

        const totalBets = parseInt(betAggregates?.totalBets || '0');
        const totalStaked = parseFloat(betAggregates?.totalStaked || '0');
        const totalPaidOut = parseFloat(betAggregates?.totalPaidOut || '0');
        const profitLoss = totalStaked - totalPaidOut;

        const metricsByLeagueRaw: any[] = await sequelize.query(`
          SELECT
            e.league,
            COUNT(b.id) as totalBets,
            SUM(b.amount) as totalStaked,
            SUM(CASE WHEN b.status = 'won' THEN b.potential_win ELSE 0 END) as totalPaidOut
          FROM bets b
          INNER JOIN events e ON b.event_id = e.id
          WHERE b.placed_at BETWEEN :weekStart AND :weekEnd
          GROUP BY e.league
          ORDER BY totalStaked DESC
        `, {
          replacements: { weekStart, weekEnd },
          type: QueryTypes.SELECT,
          transaction
        });

        const metricsByLeague: Record<string, LeagueMetrics> = {};
        for (const row of metricsByLeagueRaw) {
          const staked = parseFloat(row.totalStaked || '0');
          const paidOut = parseFloat(row.totalPaidOut || '0');
          metricsByLeague[row.league] = {
            league: row.league,
            totalBets: parseInt(row.totalBets || '0'),
            totalStaked: staked,
            totalPaidOut: paidOut,
            profitLoss: staked - paidOut
          };
        }

        const metricsBySport: Record<string, SportMetrics> = {
          football: {
            sport: 'football',
            totalBets: totalBets,
            totalStaked: totalStaked,
            totalPaidOut: totalPaidOut,
            profitLoss: profitLoss
          }
        };

        const topEventsRaw: any[] = await sequelize.query(`
          SELECT
            e.id as eventId,
            e.home_team as homeTeam,
            e.away_team as awayTeam,
            e.league,
            COUNT(b.id) as totalBets,
            SUM(b.amount) as totalStaked
          FROM events e
          INNER JOIN bets b ON e.id = b.event_id
          WHERE b.placed_at BETWEEN :weekStart AND :weekEnd
          GROUP BY e.id, e.home_team, e.away_team, e.league
          ORDER BY totalStaked DESC
          LIMIT 10
        `, {
          replacements: { weekStart, weekEnd },
          type: QueryTypes.SELECT,
          transaction
        });

        const topEvents: TopEvent[] = topEventsRaw.map(row => ({
          eventId: row.eventId,
          homeTeam: row.homeTeam,
          awayTeam: row.awayTeam,
          league: row.league,
          totalBets: parseInt(row.totalBets || '0'),
          totalStaked: parseFloat(row.totalStaked || '0')
        }));

        const filterStatsRaw = await EventFilterService.getStats();
        const filterStats = {
          activeFilters: filterStatsRaw.totalActive,
          byType: filterStatsRaw.byType
        };

        const report = await WeeklyReport.create({
          weekStart,
          weekEnd,
          totalEvents,
          totalBets,
          totalStaked,
          totalPaidOut,
          profitLoss,
          metricsByLeague: JSON.stringify(metricsByLeague),
          metricsBySport: JSON.stringify(metricsBySport),
          topEvents: JSON.stringify(topEvents),
          filterStats: JSON.stringify(filterStats),
          generatedBy: userId
        }, { transaction });

        await OutboxRepository.create({
          aggregateId: report.id,
          eventType: 'notification.week.report',
          payload: {
            reportId: report.id,
            weekStart: weekStart.toISOString(),
            weekEnd: weekEnd.toISOString(),
            summary: {
              totalEvents,
              totalBets,
              totalStaked: totalStaked.toFixed(2),
              totalPaidOut: totalPaidOut.toFixed(2),
              profitLoss: profitLoss.toFixed(2),
              profitMargin: totalStaked > 0 ? ((profitLoss / totalStaked) * 100).toFixed(2) + '%' : '0%'
            },
            topLeagues: Object.values(metricsByLeague)
              .sort((a, b) => b.profitLoss - a.profitLoss)
              .slice(0, 5)
              .map(m => ({
                league: m.league,
                profitLoss: m.profitLoss.toFixed(2),
                totalBets: m.totalBets
              })),
            topEvents: topEvents.slice(0, 5).map(e => ({
              match: `${e.homeTeam} vs ${e.awayTeam}`,
              league: e.league,
              totalStaked: e.totalStaked.toFixed(2),
              totalBets: e.totalBets
            })),
            filterStats,
            generatedAt: new Date().toISOString()
          }
        }, transaction);

        await OutboxRepository.create({
          aggregateId: report.id,
          eventType: 'audit.reports.generated',
          payload: {
            reportId: report.id,
            reportType: 'weekly',
            weekStart: weekStart.toISOString(),
            weekEnd: weekEnd.toISOString(),
            generatedBy: userId,
            summary: {
              totalEvents,
              totalBets,
              profitLoss: profitLoss.toFixed(2)
            },
            timestamp: new Date().toISOString()
          }
        }, transaction);

        await transaction.commit();

        console.log(`[WeeklyReport] Report generated successfully: ${report.id}`);
        console.log(`[WeeklyReport] Summary: ${totalEvents} events, ${totalBets} bets, P&L: ${profitLoss.toFixed(2)}`);

        return {
          success: true,
          report: {
            id: report.id,
            weekStart,
            weekEnd,
            summary: {
              totalEvents,
              totalBets,
              totalStaked,
              totalPaidOut,
              profitLoss
            },
            metricsByLeague,
            metricsBySport,
            topEvents,
            filterStats
          }
        };

      } catch (error) {
        await transaction.rollback();
        throw error;
      }

    } catch (error) {
      console.error('[WeeklyReport] Error generating report:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * List historical reports
   */
  async listReports(limit: number = 10): Promise<{ success: boolean; reports: WeeklyReport[]; total: number }> {
    try {
      const reports = await WeeklyReport.findAll({
        order: [['createdAt', 'DESC']],
        limit
      });

      const total = await WeeklyReport.count();

      return {
        success: true,
        reports,
        total
      };

    } catch (error) {
      console.error('[WeeklyReport] Error listing reports:', error);
      return {
        success: true,
        reports: [],
        total: 0
      };
    }
  }

  /**
   * Get a report by ID
   */
  async getReportById(id: string): Promise<{ success: boolean; report?: WeeklyReport; error?: string }> {
    try {
      const report = await WeeklyReport.findByPk(id);

      if (!report) {
        return {
          success: false,
          error: `Report not found with id: ${id}`
        };
      }

      return {
        success: true,
        report
      };

    } catch (error) {
      console.error('[WeeklyReport] Error getting report:', error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }
}
