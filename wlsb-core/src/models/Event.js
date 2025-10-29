const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Event = sequelize.define('Event', {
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
    type: DataTypes.ENUM('upcoming', 'live', 'finished'),
    allowNull: false,
    defaultValue: 'upcoming'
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
  tableName: 'events',
  timestamps: false,
  indexes: [
    { fields: ['external_id'], unique: true },
    { fields: ['status', 'start_time'] }
  ]
});

module.exports = Event;