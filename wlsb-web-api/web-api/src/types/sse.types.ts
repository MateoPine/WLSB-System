import { Response } from 'express';

/**
 * Cliente SSE conectado
 */
export interface SSEClient {
  id: string;
  userId: string;
  role: string;
  response: Response;
  connectedAt: Date;
  heartbeatInterval: NodeJS.Timeout;
}

/**
 * Evento SSE a enviar
 */
export interface SSEEvent {
  type: string;
  data: any;
}

/**
 * Estadísticas de clientes SSE
 */
export interface SSEStats {
  totalClients: number;
  clientsByRole: {
    bettor: number;
    fiscal: number;
    admin: number;
  };
  uptime: number;
}
