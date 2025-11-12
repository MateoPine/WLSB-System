import { Router, Request, Response } from 'express';
import axios from 'axios';
import jwsService from '../services/jws.service';

const router = Router();

/**
 * GET /events
 * Obtiene la lista de eventos desde el Core
 * Separa eventos en vivo y próximos (REQ3)
 */
router.get('/events', async (_req: Request, res: Response) => {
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

export default router;
