import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

interface OutboxAttributes {
  id: string;
  aggregate_id: string;
  event_type: string;
  payload: string;
  published_at: Date | null;
  created_at: Date;
}

interface OutboxCreationAttributes extends Optional<OutboxAttributes, 'id' | 'published_at' | 'created_at'> {}

class Outbox extends Model<OutboxAttributes, OutboxCreationAttributes> implements OutboxAttributes {
  public id!: string;
  public aggregate_id!: string;
  public event_type!: string;
  public payload!: string;
  public published_at!: Date | null;
  public created_at!: Date;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Outbox.init({
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  aggregate_id: {
    type: DataTypes.STRING(255),
    allowNull: false,
    comment: 'ID of the aggregate (userId, betId, etc.)'
  },
  event_type: {
    type: DataTypes.STRING(100),
    allowNull: false,
    comment: 'Event type (bet.placed, wallet.loaded, audit.*, etc.)'
  },
  payload: {
    type: DataTypes.TEXT,
    allowNull: false,
    comment: 'JSON stringified event data'
  },
  published_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'outbox',
  timestamps: false,
  indexes: [
    { fields: ['published_at'] },
    { fields: ['created_at'] }
  ]
});

export default Outbox;
