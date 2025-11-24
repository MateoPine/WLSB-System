import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export interface EventFilterAttributes {
  id: number;
  filterType: 'league' | 'sport' | 'country' | 'odds_max_value' | 'odds_max_multiplication';
  filterValue: string;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface EventFilterCreationAttributes extends Optional<EventFilterAttributes, 'id' | 'createdAt' | 'updatedAt'> {}

export class EventFilter extends Model<EventFilterAttributes, EventFilterCreationAttributes> implements EventFilterAttributes {
  public id!: number;
  public filterType!: 'league' | 'sport' | 'country' | 'odds_max_value' | 'odds_max_multiplication';
  public filterValue!: string;
  public isActive!: boolean;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

EventFilter.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    filterType: {
      type: DataTypes.ENUM('league', 'sport', 'country', 'odds_max_value', 'odds_max_multiplication'),
      allowNull: false,
      field: 'filter_type',
    },
    filterValue: {
      type: DataTypes.STRING(255),
      allowNull: false,
      field: 'filter_value',
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: 'is_active',
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'created_at',
    },
    updatedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'updated_at',
    },
  },
  {
    sequelize,
    tableName: 'event_filters',
    timestamps: true,
    underscored: true,
    indexes: [
      {
        name: 'idx_filter_type',
        fields: ['filter_type'],
      },
      {
        name: 'idx_is_active',
        fields: ['is_active'],
      },
      {
        name: 'idx_filter_type_value',
        fields: ['filter_type', 'filter_value'],
        unique: true,
      },
    ],
  }
);
