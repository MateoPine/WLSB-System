import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';
import { UserRole } from '../types';
import Wallet from './Wallet';

interface UserAttributes {
  id: string;
  email: string;
  external_id: string | null;
  role: UserRole;
  created_at: Date;
}

interface UserCreationAttributes extends Optional<UserAttributes, 'id' | 'created_at' | 'external_id' | 'role'> {}

class User extends Model<UserAttributes, UserCreationAttributes> implements UserAttributes {
  public id!: string;
  public email!: string;
  public external_id!: string | null;
  public role!: UserRole;
  public created_at!: Date;

  // Association
  public wallet?: Wallet;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

User.init({
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  email: {
    type: DataTypes.STRING(255),
    allowNull: false,
    unique: true,
    validate: {
      isEmail: true
    }
  },
  external_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
    comment: 'ID from OAuth provider'
  },
  role: {
    type: DataTypes.ENUM(UserRole.BETTOR, UserRole.FISCAL, UserRole.ADMIN),
    allowNull: false,
    defaultValue: UserRole.BETTOR
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  sequelize,
  tableName: 'users',
  timestamps: false,
  indexes: [
    { fields: ['email'] },
    { fields: ['role'] }
  ]
});

export default User;
