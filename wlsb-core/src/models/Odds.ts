import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

interface OddsAttributes {
  id: string;
  event_id: string;
  home: number;
  draw: number;
  away: number;
  version: number;
  updated_at: Date;
}

interface OddsCreationAttributes extends Optional<OddsAttributes, 'id' | 'version' | 'updated_at'> {}

class Odds extends Model<OddsAttributes, OddsCreationAttributes> implements OddsAttributes {
  public id!: string;
  public event_id!: string;
  public home!: number;
  public draw!: number;
  public away!: number;
  public version!: number;
  public updated_at!: Date;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Odds.init({
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  event_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'events',
      key: 'id'
    }
  },
  home: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    comment: 'Odd for home team win'
  },
  draw: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    comment: 'Odd for draw'
  },
  away: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    comment: 'Odd for away team win'
  },
  version: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
    comment: 'For optimistic locking'
  },
  updated_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'odds',
  timestamps: false,
  indexes: [
    { fields: ['event_id'] },
    { fields: ['updated_at'] }
  ]
});

export default Odds;
