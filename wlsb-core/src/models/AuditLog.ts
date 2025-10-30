import { Schema, model, Document } from 'mongoose';

// Interface para el documento de AuditLog
export interface IAuditLog extends Document {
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
  createdAt: Date;
}

// Schema de Mongoose para AuditLog
const AuditLogSchema = new Schema<IAuditLog>(
  {
    eventType: {
      type: String,
      required: true,
      index: true,
    },
    aggregateId: {
      type: String,
      index: true,
    },
    aggregateType: {
      type: String,
    },
    data: {
      type: Schema.Types.Mixed,
      required: true,
    },
    metadata: {
      timestamp: {
        type: Date,
        required: true,
      },
      source: String,
      correlationId: String,
    },
    actor: {
      id: String,
      type: String,
      email: String,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'audit_logs',
  }
);

// Índices compuestos para queries comunes
AuditLogSchema.index({ aggregateId: 1, eventType: 1 });
AuditLogSchema.index({ 'actor.id': 1 });
AuditLogSchema.index({ timestamp: -1 });

// Crear y exportar el modelo
const AuditLog = model<IAuditLog>('AuditLog', AuditLogSchema);

export default AuditLog;
