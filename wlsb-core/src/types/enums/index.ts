/**
 * Estado de un evento deportivo
 */
export enum EventStatus {
  PENDING = 'pending',
  LIVE = 'live',
  FINISHED = 'finished',
  CANCELLED = 'cancelled'
}

/**
 * Opciones de apuesta disponibles
 */
export enum BetOption {
  HOME = 'home',
  DRAW = 'draw',
  AWAY = 'away'
}

/**
 * Roles de usuario en el sistema
 */
export enum UserRole {
  BETTOR = 'bettor',
  FISCAL = 'fiscal',
  ADMIN = 'admin'
}

/**
 * Estado del mensaje en el outbox
 */
export enum OutboxStatus {
  PENDING = 'pending',
  PUBLISHED = 'published',
  FAILED = 'failed'
}
