import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';
import { BetOption } from '../types';

interface BetAttributes {
  id: string;
  user_id: string;
  event_id: string;
  option: BetOption;
  amount: number;
  odd_value: number;
  potential_win: number;
  status: 'pending' | 'won' | 'lost';
  placed_at: Date;
}

interface BetCreationAttributes extends Optional<BetAttributes, 'id' | 'status' | 'placed_at'> {}

class Bet extends Model<BetAttributes, BetCreationAttributes> implements BetAttributes {
  public id!: string;
  public user_id!: string;
  public event_id!: string;
  public option!: BetOption;
  public amount!: number;
  public odd_value!: number;
  public potential_win!: number;
  public status!: 'pending' | 'won' | 'lost';
  public placed_at!: Date;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Bet.init({
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  user_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  event_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'events',
      key: 'id'
    }
  },
  option: {
    type: DataTypes.ENUM(BetOption.HOME, BetOption.DRAW, BetOption.AWAY),
    allowNull: false
  },
  amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    validate: {
      min: 1
    }
  },
  odd_value: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    comment: 'Odd value at bet time'
  },
  potential_win: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    comment: 'amount * odd_value'
  },
  status: {
    type: DataTypes.ENUM('pending', 'won', 'lost'),
    allowNull: false,
    defaultValue: 'pending'
  },
  placed_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'bets',
  timestamps: false,
  indexes: [
    { fields: ['user_id', 'event_id'] },
    { fields: ['user_id', 'status'] },
    { fields: ['event_id', 'status'] },
    { fields: ['placed_at'] }
  ]
});

export default Bet;
