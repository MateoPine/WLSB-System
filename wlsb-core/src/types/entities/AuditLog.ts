/**
 * Interfaz de dominio para Audit Log (MongoDB)
 */
export interface IAuditLog {
  id?: string;
  eventType: string;
  aggregateId?: string;
  aggregateType?: string;
  data: Record<string, any>;
  metadata: {
    timestamp: Date;
    source?: string;
    correlationId?: string;
    [key: string]: any;
  };
  actor?: {
    id?: string;
    type?: string;
    email?: string;
    [key: string]: any;
  };
  timestamp: Date;
  createdAt?: Date;
}

/**
 * Datos para crear un audit log
 */
export interface ICreateAuditLog {
  eventType: string;
  aggregateId?: string;
  aggregateType?: string;
  data: Record<string, any>;
  metadata: {
    timestamp: Date;
    source?: string;
    correlationId?: string;
    [key: string]: any;
  };
  actor?: {
    id?: string;
    type?: string;
    email?: string;
    [key: string]: any;
  };
  timestamp?: Date;
}
