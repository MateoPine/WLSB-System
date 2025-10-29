const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Bet = sequelize.define('Bet', {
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
    type: DataTypes.ENUM('home', 'draw', 'away'),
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
  tableName: 'bets',
  timestamps: false,
  indexes: [
    { fields: ['user_id', 'event_id'] },
    { fields: ['placed_at'] }
  ]
});

module.exports = Bet;