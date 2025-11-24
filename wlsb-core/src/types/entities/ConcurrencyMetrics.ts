/**
 * Métricas de concurrencia para monitoreo de optimistic locking
 */
export interface ConcurrencyMetrics {
  totalUpdates: number;              // Total de actualizaciones intentadas
  successfulUpdates: number;         // Actualizaciones exitosas
  failedUpdates: number;             // Actualizaciones que fallaron después de todos los retries
  optimisticLockConflicts: number;   // Conflictos de optimistic locking detectados
  totalRetries: number;              // Total de reintentos realizados
  retriesByAttempt: Record<number, number>; // Reintentos por número de intento (1, 2, 3...)
  avgRetriesPerUpdate: number;       // Promedio de reintentos por actualización
  maxRetriesReached: number;         // Veces que se alcanzó el máximo de retries
}
