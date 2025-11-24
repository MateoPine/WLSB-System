import { Router, Request, Response } from 'express';
import axios from 'axios';
import { authenticate } from '../middlewares/authenticate';
import { authorizeRole } from '../middlewares/authorizeRole';
import jwsService from '../services/jws.service';

const router = Router();

/**
 * POST /fiscal/events/result
 * Registra el resultado de un evento (solo rol fiscal)
 * Delega al Core service
 */
router.post(
  '/events/result',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const { eventId, localGoals, visitorGoals } = req.body;
      const userId = req.user?.userId || 'unknown';

      // Validaciones
      if (!eventId || localGoals === undefined || visitorGoals === undefined) {
        return res.status(400).json({
          success: false,
          error: 'Missing required fields',
          message: 'eventId, localGoals, and visitorGoals are required',
          timestamp: new Date().toISOString()
        });
      }

      if (typeof localGoals !== 'number' || typeof visitorGoals !== 'number') {
        return res.status(400).json({
          success: false,
          error: 'Invalid field types',
          message: 'localGoals and visitorGoals must be numbers',
          timestamp: new Date().toISOString()
        });
      }

      if (localGoals < 0 || visitorGoals < 0) {
        return res.status(400).json({
          success: false,
          error: 'Invalid values',
          message: 'Goals cannot be negative',
          timestamp: new Date().toISOString()
        });
      }

      // Firmar request con JWS
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
      const jws = jwsService.signRequestToCore(
        { eventId, homeGoals: localGoals, awayGoals: visitorGoals },
        userId
      );

      // Enviar al Core
      const response = await axios.post(
        `${coreUrl}/internal/events/result`,
        { eventId, homeGoals: localGoals, awayGoals: visitorGoals },
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 5000
        }
      );

      console.log(JSON.stringify({
        type: 'fiscal',
        action: 'register_result',
        eventId,
        localGoals,
        visitorGoals,
        userId,
        requestId: (req as any).requestId,
        timestamp: new Date().toISOString()
      }));

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error registering event result:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to register event result',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * GET /fiscal/filters
 * Lista los filtros de eventos (solo rol fiscal)
 * Delega al Core service
 */
router.get(
  '/filters',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId || 'unknown';
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore({}, userId);

      // Construir query params
      const queryParams = new URLSearchParams();
      if (req.query.filterType) queryParams.append('filterType', req.query.filterType as string);
      if (req.query.isActive) queryParams.append('isActive', req.query.isActive as string);

      const queryString = queryParams.toString();
      const url = `${coreUrl}/internal/filters${queryString ? `?${queryString}` : ''}`;

      // Enviar al Core
      const response = await axios.get(url, {
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json'
        },
        timeout: 5000
      });

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error fetching filters:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to fetch filters',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * POST /fiscal/filters
 * Crea un nuevo filtro de eventos (solo rol fiscal)
 * Delega al Core service
 */
router.post(
  '/filters',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const { type, value, active } = req.body;
      const userId = req.user?.userId || 'unknown';

      // Validaciones
      if (!type || !value) {
        return res.status(400).json({
          success: false,
          error: 'Missing required fields',
          message: 'type and value are required',
          timestamp: new Date().toISOString()
        });
      }

      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const payload = { filterType: type, filterValue: value, isActive: active !== false };
      const jws = jwsService.signRequestToCore(payload, userId);

      // Enviar al Core
      const response = await axios.post(
        `${coreUrl}/internal/filters`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 5000
        }
      );

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error creating filter:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to create filter',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * PUT /fiscal/filters/:filterId
 * Actualiza un filtro existente (solo rol fiscal)
 * Delega al Core service
 */
router.put(
  '/filters/:filterId',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const { filterId } = req.params;
      const { value, active } = req.body;
      const userId = req.user?.userId || 'unknown';

      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Construir payload solo con campos proporcionados
      const payload: any = {};
      if (value !== undefined) payload.filterValue = value;
      if (active !== undefined) payload.isActive = active;

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore(payload, userId);

      // Enviar al Core
      const response = await axios.put(
        `${coreUrl}/internal/filters/${filterId}`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 5000
        }
      );

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error updating filter:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to update filter',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * DELETE /fiscal/filters/:filterId
 * Elimina un filtro (solo rol fiscal)
 * Delega al Core service
 */
router.delete(
  '/filters/:filterId',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const { filterId } = req.params;
      const userId = req.user?.userId || 'unknown';

      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore({}, userId);

      // Enviar al Core
      const response = await axios.delete(
        `${coreUrl}/internal/filters/${filterId}`,
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 5000
        }
      );

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error deleting filter:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to delete filter',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * POST /fiscal/reports/weekly
 * Genera un reporte semanal (solo rol fiscal)
 * Delega al Core service
 */
router.post(
  '/reports/weekly',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId || 'unknown';
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore({}, userId);

      // Enviar al Core
      const response = await axios.post(
        `${coreUrl}/internal/reports/weekly`,
        {},
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error generating weekly report:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to generate weekly report',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * GET /fiscal/reports/weekly
 * Lista todos los reportes semanales (solo rol fiscal)
 * Delega al Core service
 */
router.get(
  '/reports/weekly',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId || 'unknown';
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore({}, userId);

      // Construir query params
      const queryParams = new URLSearchParams();
      if (req.query.startDate) queryParams.append('startDate', req.query.startDate as string);
      if (req.query.endDate) queryParams.append('endDate', req.query.endDate as string);

      const queryString = queryParams.toString();
      const url = `${coreUrl}/internal/reports/weekly${queryString ? `?${queryString}` : ''}`;

      // Enviar al Core
      const response = await axios.get(url, {
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json'
        },
        timeout: 5000
      });

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error fetching weekly reports:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to fetch weekly reports',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * GET /fiscal/reports/weekly/:id
 * Obtiene un reporte semanal específico (solo rol fiscal)
 * Delega al Core service
 */
router.get(
  '/reports/weekly/:id',
  authenticate,
  authorizeRole(['fiscal']),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const userId = req.user?.userId || 'unknown';
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';

      // Firmar request con JWS
      const jws = jwsService.signRequestToCore({}, userId);

      // Enviar al Core
      const response = await axios.get(
        `${coreUrl}/internal/reports/weekly/${id}`,
        {
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          },
          timeout: 5000
        }
      );

      return res.status(200).json(response.data);

    } catch (error) {
      console.error('Error fetching weekly report:', error);

      if (axios.isAxiosError(error) && error.response) {
        return res.status(error.response.status).json(error.response.data);
      }

      return res.status(500).json({
        success: false,
        error: 'Failed to fetch weekly report',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

export default router;
