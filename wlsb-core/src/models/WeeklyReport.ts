import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export interface WeeklyReportAttributes {
  id: string;
  weekStart: Date;
  weekEnd: Date;
  totalEvents: number;
  totalBets: number;
  totalStaked: number;
  totalPaidOut: number;
  profitLoss: number;
  metricsByLeague: string;
  metricsBySport: string;
  topEvents: string;
  filterStats: string;
  generatedBy: string;
  createdAt: Date;
}

export interface WeeklyReportCreationAttributes
  extends Optional<WeeklyReportAttributes, 'id' | 'createdAt'> {}

export class WeeklyReport extends Model<WeeklyReportAttributes, WeeklyReportCreationAttributes>
  implements WeeklyReportAttributes {
  public id!: string;
  public weekStart!: Date;
  public weekEnd!: Date;
  public totalEvents!: number;
  public totalBets!: number;
  public totalStaked!: number;
  public totalPaidOut!: number;
  public profitLoss!: number;
  public metricsByLeague!: string;
  public metricsBySport!: string;
  public topEvents!: string;
  public filterStats!: string;
  public generatedBy!: string;
  public readonly createdAt!: Date;
}

WeeklyReport.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    weekStart: {
      type: DataTypes.DATE,
      allowNull: false,
      field: 'week_start',
    },
    weekEnd: {
      type: DataTypes.DATE,
      allowNull: false,
      field: 'week_end',
    },
    totalEvents: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      field: 'total_events',
    },
    totalBets: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      field: 'total_bets',
    },
    totalStaked: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      field: 'total_staked',
    },
    totalPaidOut: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      field: 'total_paid_out',
    },
    profitLoss: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      field: 'profit_loss',
    },
    metricsByLeague: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'metrics_by_league',
      comment: 'JSON: { "Premier League": { bets: 100, staked: 5000, paidOut: 3000, profit: 2000 } }',
    },
    metricsBySport: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'metrics_by_sport',
      comment: 'JSON: { "football": { bets: 200, staked: 10000, paidOut: 7000, profit: 3000 } }',
    },
    topEvents: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'top_events',
      comment: 'JSON: [{ eventId, homeTeam, awayTeam, totalBets, totalStaked }]',
    },
    filterStats: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'filter_stats',
      comment: 'JSON: { activeFilters: 5, byType: { league: 3, sport: 2 } }',
    },
    generatedBy: {
      type: DataTypes.UUID,
      allowNull: false,
      field: 'generated_by',
      comment: 'User ID who generated the report',
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'created_at',
    },
  },
  {
    sequelize,
    tableName: 'weekly_reports',
    timestamps: false,
    indexes: [
      {
        name: 'idx_week_start',
        fields: ['week_start'],
      },
      {
        name: 'idx_created_at',
        fields: ['created_at'],
      },
    ],
  }
);

export default WeeklyReport;
