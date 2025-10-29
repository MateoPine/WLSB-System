const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Odds = sequelize.define('Odds', {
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
  tableName: 'odds',
  timestamps: false,
  indexes: [
    { fields: ['event_id'] },
    { fields: ['updated_at'] }
  ]
});

module.exports = Odds;