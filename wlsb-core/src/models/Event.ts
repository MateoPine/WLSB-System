import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';
import { EventStatus } from '../types';

interface EventAttributes {
  id: string;
  external_id: string;
  home_team: string;
  away_team: string;
  league: string;
  status: EventStatus;
  start_time: Date;
  result_home: number | null;
  result_away: number | null;
  created_at: Date;
}

interface EventCreationAttributes extends Optional<EventAttributes, 'id' | 'status' | 'result_home' | 'result_away' | 'created_at'> {}

class Event extends Model<EventAttributes, EventCreationAttributes> implements EventAttributes {
  public id!: string;
  public external_id!: string;
  public home_team!: string;
  public away_team!: string;
  public league!: string;
  public status!: EventStatus;
  public start_time!: Date;
  public result_home!: number | null;
  public result_away!: number | null;
  public created_at!: Date;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Event.init({
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  external_id: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
    comment: 'ID from LSO'
  },
  home_team: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  away_team: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  league: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM(EventStatus.PENDING, EventStatus.LIVE, EventStatus.FINISHED, EventStatus.CANCELLED),
    allowNull: false,
    defaultValue: EventStatus.PENDING
  },
  start_time: {
    type: DataTypes.DATE,
    allowNull: false
  },
  result_home: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  result_away: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'events',
  timestamps: false,
  indexes: [
    { fields: ['external_id'], unique: true },
    { fields: ['status', 'start_time'] }
  ]
});

export default Event;
