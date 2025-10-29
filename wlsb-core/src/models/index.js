const User = require('./User');
const Wallet = require('./Wallet');
const Event = require('./Event');
const Bet = require('./Bet');
const Outbox = require('./Outbox');

User.hasOne(Wallet, { foreignKey: 'user_id', as: 'wallet' });
Wallet.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(Bet, { foreignKey: 'user_id', as: 'bets' });
Bet.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Event.hasMany(Bet, { foreignKey: 'event_id', as: 'bets' });
Bet.belongsTo(Event, { foreignKey: 'event_id', as: 'event' });

module.exports = { User, Wallet, Event, Bet, Outbox };