const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Outbox = sequelize.define('Outbox', {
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
  tableName: 'outbox',
  timestamps: false,
  indexes: [
    { fields: ['published_at'] },
    { fields: ['created_at'] }
  ]
});

module.exports = Outbox;