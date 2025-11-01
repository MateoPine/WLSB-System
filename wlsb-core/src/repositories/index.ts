/**
 * Barrel export para Repositories
 * 
 * Permite importar todos los repositories desde un único punto:
 * import { BetRepository, UserRepository } from './repositories';
 */

export { default as BetRepository } from './BetRepository';
export { default as EventRepository } from './EventRepository';
export { default as OddsRepository } from './OddsRepository';
export { default as OutboxRepository } from './OutboxRepository';
export { default as UserRepository } from './UserRepository';
export { default as WalletRepository } from './WalletRepository';
