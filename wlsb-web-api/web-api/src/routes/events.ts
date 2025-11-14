import { Router, Request, Response } from 'express';
import axios from 'axios';
import jwsService from '../services/jws.service';
import sseService from '../services/sse.service';
import { authenticate } from '../middlewares/authenticate';

const router = Router();

/**
 * GET /events
 * Obtiene la lista de eventos desde el Core
 * Separa eventos en vivo y próximos (REQ3)
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    
    // Sprint 2 Día 6: Firmar request con JWS
    const jws = jwsService.signRequestToCore(
      { action: 'list_events' },
      'system' // userId para requests del sistema
    );

    // Enviar request con JWS en Authorization header
    const response = await axios.get(`${coreUrl}/internal/events`, {
      headers: {
        'Authorization': `Bearer ${jws}`
      },
      timeout: 5000
    });

    // Core devuelve { success: true, count, events: [...] }
    const coreResponse = response.data;
    const events = coreResponse.events || [];

    // Separar eventos según estado (REQ3)
    const now = new Date();
    const liveEvents = events.filter((event: any) => 
      event.status === 'live'
    );
    
    const upcomingEvents = events.filter((event: any) => 
      event.status === 'upcoming' && new Date(event.start_time) > now
    );

    res.status(200).json({
      success: true,
      data: {
        live: liveEvents,
        upcoming: upcomingEvents
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching events from Core:', error);
    
    res.status(503).json({
      success: false,
      error: 'Failed to fetch events from Core',
      message: (error as any).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /events/stream
 * Server-Sent Events (SSE) endpoint para odds real-time
 * Sprint 2 Día 9: SSE Setup
 * 
 * Requisitos:
 * - Autenticación JWT requerida
 * - Mantiene conexión abierta
 * - Heartbeat cada 30s
 * - Cleanup automático al desconectar
 */
router.get('/stream', authenticate, (req: Request, res: Response) => {
  try {
    // Obtener datos del usuario autenticado
    const userId = req.user?.userId || 'unknown';
    const role = req.user?.role || 'bettor';

    // Configurar headers SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no' // Disable nginx buffering
    });

    // Enviar mensaje de bienvenida
    res.write(`event: connected\n`);
    res.write(`data: ${JSON.stringify({ 
      message: 'SSE connection established',
      userId,
      timestamp: new Date().toISOString()
    })}\n\n`);

    // Registrar cliente en SSE Service
    const clientId = sseService.addClient(res, userId, role);

    // Log de conexión establecida
    console.log(JSON.stringify({
      type: 'sse',
      action: 'stream_connected',
      clientId,
      userId,
      role,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Cleanup al cerrar conexión
    req.on('close', () => {
      sseService.removeClient(clientId);
      
      console.log(JSON.stringify({
        type: 'sse',
        action: 'stream_closed',
        clientId,
        userId,
        requestId: req.requestId,
        timestamp: new Date().toISOString()
      }));
    });

  } catch (error) {
    console.error('[EventsRoute] ❌ SSE connection error:', error);
    
    // Si hay error, enviar respuesta de error y cerrar
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: 'Failed to establish SSE connection',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
});

export default router;
