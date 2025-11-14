import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import jwtService from '../services/jwt.service';
import sessionService from '../services/session.service';
import jwsService from '../services/jws.service';
import { authRateLimit } from '../middlewares/rateLimit';
import { OAuth2CallbackRequest, AuthResponse } from '../types/auth.types';

const router = Router();

/**
 * POST /auth/external/callback
 * OAuth2 Mock - Simula el callback de un proveedor OAuth2 externo
 * En producción, esto vendría de Auth0, Google, etc.
 * 
 * Por ahora, recibe un code y simula la autenticación
 */
router.post('/auth/external/callback', authRateLimit, async (req: Request, res: Response) => {
  try {
    const { code } = req.body as OAuth2CallbackRequest;

    // Validar que venga el code
    if (!code) {
      res.status(400).json({
        success: false,
        error: 'Missing authorization code',
        message: 'The "code" parameter is required',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // MOCK: Simular validación del code con proveedor OAuth2
    // En producción, aquí harías una petición al proveedor para intercambiar
    // el code por un access_token y obtener la info del usuario
    
    // Simular obtención de info del usuario desde el proveedor
    const mockUserInfo = {
      id: uuidv4(), // En producción vendría del proveedor
      email: `user_${code}@example.com`, // Usar el code para generar email único
      name: `User ${code.substring(0, 8)}`,
      external_id: code // ID del usuario en el sistema externo
    };

    // Crear o buscar usuario en Core (con wallet automático)
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    const tempUserId = uuidv4(); // Temporal para firmar el JWS
    
    const jws = jwsService.signRequestToCore(
      { 
        email: mockUserInfo.email,
        externalId: mockUserInfo.external_id,
        role: 'bettor'
      },
      tempUserId // Usamos ID temporal ya que el usuario aún no existe
    );

    const userResponse = await axios.post(
      `${coreUrl}/internal/users`,
      {
        email: mockUserInfo.email,
        externalId: mockUserInfo.external_id,
        role: 'bettor'
      },
      {
        timeout: 5000,
        headers: {
          'Authorization': `Bearer ${jws}`,
          'Content-Type': 'application/json'
        }
      }
    );

    const { userId, email, role, wallet } = userResponse.data.data;

    // Generar JWT token
    const token = jwtService.generateToken({
      userId,
      email,
      role
    });

    // Guardar sesión en Redis
    await sessionService.saveSession(userId, {
      userId,
      email,
      role,
      createdAt: new Date().toISOString()
    });

    // Log de autenticación exitosa
    console.log(JSON.stringify({
      type: 'auth',
      action: 'oauth2_login',
      userId,
      email,
      provider: 'mock',
      walletCreated: wallet ? true : false,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Response exitoso
    const response: AuthResponse = {
      success: true,
      token,
      user: {
        userId,
        email: mockUserInfo.email,
        role: 'bettor'
      },
      expiresIn: jwtService.getExpiresIn()
    };

    res.status(200).json(response);
  } catch (error) {
    console.error('OAuth2 callback error:', error);
    res.status(500).json({
      success: false,
      error: 'Authentication failed',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * POST /auth/logout
 * Cierra la sesión del usuario (elimina de Redis)
 */
router.post('/auth/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      res.status(401).json({
        success: false,
        error: 'Not authenticated',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwtService.verifyToken(token);

    // Eliminar sesión de Redis
    await sessionService.deleteSession(decoded.userId);

    console.log(JSON.stringify({
      type: 'auth',
      action: 'logout',
      userId: decoded.userId,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Logout failed',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /auth/me
 * Obtiene información del usuario autenticado
 * (Endpoint protegido - requiere token)
 */
router.get('/auth/me', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      res.status(401).json({
        success: false,
        error: 'Not authenticated',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwtService.verifyToken(token);

    // Verificar sesión en Redis
    const session = await sessionService.getSession(decoded.userId);
    
    if (!session) {
      res.status(401).json({
        success: false,
        error: 'Session expired',
        message: 'Please login again',
        timestamp: new Date().toISOString()
      });
      return;
    }

    res.status(200).json({
      success: true,
      user: {
        userId: decoded.userId,
        email: decoded.email,
        role: decoded.role,
        sessionCreatedAt: session.createdAt
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      error: 'Invalid token',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
