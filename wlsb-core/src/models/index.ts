import User from './User';
import Wallet from './Wallet';
import Event from './Event';
import Bet from './Bet';
import Outbox from './Outbox';
import Odds from './Odds';
import { EventFilter } from './EventFilter';
import WeeklyReport from './WeeklyReport';

// Define associations
User.hasOne(Wallet, { foreignKey: 'user_id', as: 'wallet' });
Wallet.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(Bet, { foreignKey: 'user_id', as: 'bets' });
Bet.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Event.hasMany(Bet, { foreignKey: 'event_id', as: 'bets' });
Bet.belongsTo(Event, { foreignKey: 'event_id', as: 'event' });

Event.hasOne(Odds, { foreignKey: 'event_id', as: 'odds' });
Odds.belongsTo(Event, { foreignKey: 'event_id', as: 'event' });

export { User, Wallet, Event, Bet, Outbox, Odds, EventFilter, WeeklyReport };
