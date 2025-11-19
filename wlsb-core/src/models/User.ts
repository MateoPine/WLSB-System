import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';
import { UserRole } from '../types';
import Wallet from './Wallet';
import bcrypt from 'bcrypt';

interface UserAttributes {
  id: string;
  email: string;
  external_id: string | null;
  password: string | null;
  role: UserRole;
  created_at: Date;
}

interface UserCreationAttributes extends Optional<UserAttributes, 'id' | 'created_at' | 'external_id' | 'password' | 'role'> {}

class User extends Model<UserAttributes, UserCreationAttributes> implements UserAttributes {
  public id!: string;
  public email!: string;
  public external_id!: string | null;
  public password!: string | null;
  public role!: UserRole;
  public created_at!: Date;

  // Association
  public wallet?: Wallet;

  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;

  /**
   * Validate password against stored hash
   * Returns true if password matches, false otherwise
   */
  public async validatePassword(plainPassword: string): Promise<boolean> {
    if (!this.password) {
      return false;
    }
    return bcrypt.compare(plainPassword, this.password);
  }

  /**
   * Static method to hash a password
   * Used in seeders and user creation
   */
  public static async hashPassword(plainPassword: string): Promise<string> {
    const saltRounds = 10;
    return bcrypt.hash(plainPassword, saltRounds);
  }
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
  password: {
    type: DataTypes.STRING(255),
    allowNull: true,
    comment: 'Hashed password for local authentication (fiscal/admin users)'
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
