import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

interface WalletAttributes {
  id: string;
  user_id: string;
  balance: number;
  updated_at: Date;
}

interface WalletCreationAttributes extends Optional<WalletAttributes, 'id' | 'balance' | 'updated_at'> {}

class Wallet extends Model<WalletAttributes, WalletCreationAttributes> implements WalletAttributes {
  public id!: string;
  public user_id!: string;
  public balance!: number;
  public updated_at!: Date;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Wallet.init({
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
  balance: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  updated_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'wallets',
  timestamps: false,
  indexes: [
    { fields: ['user_id'], unique: true }
  ]
});

export default Wallet;
