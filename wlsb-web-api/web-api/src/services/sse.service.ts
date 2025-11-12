import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { SSEClient, SSEStats } from '../types/sse.types';

/**
 * SSE Service - Gestión de clientes Server-Sent Events
 * Sprint 2 Día 9: SSE Setup
 * 
 * Responsabilidades:
 * - Mantener mapa de clientes conectados
 * - Broadcast de eventos a todos los clientes
 * - Broadcast a usuarios específicos
 * - Heartbeat automático cada 30s
 * - Cleanup al desconectar
 */
class SSEService {
  private clients: Map<string, SSEClient>;
  private startTime: Date;
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 segundos

  constructor() {
    this.clients = new Map();
    this.startTime = new Date();
    console.log('[SSEService] 🔌 Initialized');
  }

  /**
   * Agregar un nuevo cliente SSE
   */
  addClient(response: Response, userId: string, role: string): string {
    const clientId = uuidv4();

    // Configurar heartbeat (cada 30s)
    const heartbeatInterval = setInterval(() => {
      try {
        // SSE comment format para heartbeat
        response.write(': heartbeat\n\n');
      } catch (error) {
        console.error(`[SSEService] ❌ Heartbeat failed for client ${clientId}:`, error);
        this.removeClient(clientId);
      }
    }, this.HEARTBEAT_INTERVAL);

    // Guardar cliente
    const client: SSEClient = {
      id: clientId,
      userId,
      role,
      response,
      connectedAt: new Date(),
      heartbeatInterval
    };

    this.clients.set(clientId, client);

    console.log(JSON.stringify({
      type: 'sse',
      action: 'client_connected',
      clientId,
      userId,
      role,
      totalClients: this.clients.size,
      timestamp: new Date().toISOString()
    }));

    return clientId;
  }

  /**
   * Remover un cliente SSE
   */
  removeClient(clientId: string): void {
    const client = this.clients.get(clientId);
    
    if (client) {
      // Limpiar heartbeat
      clearInterval(client.heartbeatInterval);
      
      // Cerrar conexión si aún está abierta
      try {
        client.response.end();
      } catch (error) {
        // Ignorar errores al cerrar (puede ya estar cerrado)
      }

      // Remover del mapa
      this.clients.delete(clientId);

      console.log(JSON.stringify({
        type: 'sse',
        action: 'client_disconnected',
        clientId,
        userId: client.userId,
        role: client.role,
        connectionDuration: Date.now() - client.connectedAt.getTime(),
        totalClients: this.clients.size,
        timestamp: new Date().toISOString()
      }));
    }
  }

  /**
   * Broadcast a todos los clientes conectados
   */
  broadcast(eventType: string, data: any): void {
    const message = this.formatSSEMessage(eventType, data);
    let successCount = 0;
    let failureCount = 0;

    this.clients.forEach((client, clientId) => {
      try {
        client.response.write(message);
        successCount++;
      } catch (error) {
        console.error(`[SSEService] ❌ Failed to send to client ${clientId}:`, error);
        failureCount++;
        // Remover cliente con error
        this.removeClient(clientId);
      }
    });

    console.log(JSON.stringify({
      type: 'sse',
      action: 'broadcast',
      eventType,
      totalClients: this.clients.size,
      successCount,
      failureCount,
      timestamp: new Date().toISOString()
    }));
  }

  /**
   * Enviar evento a un usuario específico
   */
  broadcastToUser(userId: string, eventType: string, data: any): void {
    const message = this.formatSSEMessage(eventType, data);
    let sentCount = 0;

    this.clients.forEach((client, clientId) => {
      if (client.userId === userId) {
        try {
          client.response.write(message);
          sentCount++;
        } catch (error) {
          console.error(`[SSEService] ❌ Failed to send to user ${userId}:`, error);
          this.removeClient(clientId);
        }
      }
    });

    console.log(JSON.stringify({
      type: 'sse',
      action: 'broadcast_to_user',
      userId,
      eventType,
      sentCount,
      timestamp: new Date().toISOString()
    }));
  }

  /**
   * Enviar evento a clientes con rol específico
   */
  broadcastToRole(role: string, eventType: string, data: any): void {
    const message = this.formatSSEMessage(eventType, data);
    let sentCount = 0;

    this.clients.forEach((client, clientId) => {
      if (client.role === role) {
        try {
          client.response.write(message);
          sentCount++;
        } catch (error) {
          console.error(`[SSEService] ❌ Failed to send to role ${role}:`, error);
          this.removeClient(clientId);
        }
      }
    });

    console.log(JSON.stringify({
      type: 'sse',
      action: 'broadcast_to_role',
      role,
      eventType,
      sentCount,
      timestamp: new Date().toISOString()
    }));
  }

  /**
   * Formatear mensaje SSE según estándar
   * https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events
   */
  private formatSSEMessage(eventType: string, data: any): string {
    const dataString = typeof data === 'string' ? data : JSON.stringify(data);
    return `event: ${eventType}\ndata: ${dataString}\n\n`;
  }

  /**
   * Obtener estadísticas de clientes conectados
   */
  getStats(): SSEStats {
    const clientsByRole = {
      bettor: 0,
      fiscal: 0,
      admin: 0
    };

    this.clients.forEach(client => {
      if (client.role === 'bettor') clientsByRole.bettor++;
      else if (client.role === 'fiscal') clientsByRole.fiscal++;
      else if (client.role === 'admin') clientsByRole.admin++;
    });

    return {
      totalClients: this.clients.size,
      clientsByRole,
      uptime: Date.now() - this.startTime.getTime()
    };
  }

  /**
   * Obtener cantidad de clientes conectados
   */
  getClientCount(): number {
    return this.clients.size;
  }

  /**
   * Verificar si un usuario está conectado
   */
  isUserConnected(userId: string): boolean {
    for (const client of this.clients.values()) {
      if (client.userId === userId) {
        return true;
      }
    }
    return false;
  }

  /**
   * Desconectar todos los clientes (para shutdown)
   */
  disconnectAll(): void {
    console.log(`[SSEService] 📴 Disconnecting all clients (${this.clients.size})`);
    
    this.clients.forEach((_client, clientId) => {
      this.removeClient(clientId);
    });

    console.log('[SSEService] ✅ All clients disconnected');
  }
}

// Singleton instance
const sseService = new SSEService();

export default sseService;
