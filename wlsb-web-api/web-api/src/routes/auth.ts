import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import passport from 'passport';
import jwtService from '../services/jwt.service';
import sessionService from '../services/session.service';
import jwsService from '../services/jws.service';
import { authRateLimit } from '../middlewares/rateLimit';
import { AuthResponse, FiscalLoginRequest } from '../types/auth.types';
import { GoogleUserInfo } from '../config/oauth';

const router = Router();

/**
 * GET /auth/google/login
 * Inicia el flujo OAuth2 con Google
 * Redirige al usuario a la página de autorización de Google
 */
router.get('/auth/google/login', 
  passport.authenticate('google', { 
    scope: ['profile', 'email'],
    session: false // No usamos sesiones de Passport, usamos JWT
  })
);

/**
 * GET /auth/external/callback
 * Callback de Google OAuth2
 * Google redirige aquí después de que el usuario autoriza la aplicación
 */
router.get('/auth/external/callback',
  passport.authenticate('google', { 
    session: false,
    failureRedirect: '/auth/login?error=oauth_failed'
  }),
  async (req: Request, res: Response) => {
    try {
      // Passport adjunta el usuario en req.user después de la autenticación exitosa
      // Como usamos 'as any' en oauth.ts, necesitamos hacer type assertion aquí
      const googleUser = req.user as unknown as GoogleUserInfo;

      if (!googleUser || !googleUser.email) {
        res.status(400).json({
          success: false,
          error: 'OAuth authentication failed',
          message: 'No user information received from Google',
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Crear o buscar usuario en Core
      const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
      const tempUserId = uuidv4(); // Temporal para firmar el JWS
      
      const jws = jwsService.signRequestToCore(
        { 
          email: googleUser.email,
          externalId: googleUser.googleId,
          role: 'bettor'
        },
        tempUserId
      );

      let coreResponse;
      try {
        coreResponse = await axios.post(
          `${coreUrl}/internal/users`,
          {
            email: googleUser.email,
            externalId: googleUser.googleId,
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
      } catch (error: any) {
        console.error('[OAuth2 Callback] Core connection error:', error.message);
        res.status(503).json({
          success: false,
          error: 'Service unavailable',
          message: 'Unable to connect to user service',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const { userId, email, role, wallet } = coreResponse.data.data;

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
        action: 'oauth2_google_success',
        userId,
        email,
        googleId: googleUser.googleId,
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
          email,
          role: 'bettor'
        },
        expiresIn: jwtService.getExpiresIn()
      };

      // En producción, redirigir al frontend con el token
      // Por ahora devolver JSON para testing
      res.status(200).json(response);

    } catch (error) {
      console.error('[OAuth2 Callback] Unexpected error:', error);
      res.status(500).json({
        success: false,
        error: 'Authentication failed',
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

/**
 * POST /auth/fiscal/login
 * Login para usuarios fiscales y administradores
 * Autenticación local con email + password
 */
router.post('/auth/fiscal/login', authRateLimit, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body as FiscalLoginRequest;

    // Validar campos requeridos
    if (!email || !password) {
      res.status(400).json({
        success: false,
        error: 'Missing required fields',
        message: 'Email and password are required',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Validar formato de email básico
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      res.status(400).json({
        success: false,
        error: 'Invalid email format',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Validar credenciales con Core
    const coreUrl = process.env.CORE_API_URL || 'http://localhost:3001';
    const tempUserId = uuidv4(); // Temporal para firmar el JWS
    
    const jws = jwsService.signRequestToCore(
      { email, password },
      tempUserId
    );

    let coreResponse;
    try {
      coreResponse = await axios.post(
        `${coreUrl}/internal/users/validate`,
        { email, password },
        {
          timeout: 30000,
          headers: {
            'Authorization': `Bearer ${jws}`,
            'Content-Type': 'application/json'
          }
        }
      );
    } catch (error: any) {
      if (error.response?.status === 401) {
        // Credenciales inválidas
        console.log(JSON.stringify({
          type: 'auth',
          action: 'fiscal_login_failed',
          email,
          reason: 'invalid_credentials',
          requestId: req.requestId,
          timestamp: new Date().toISOString()
        }));

        res.status(401).json({
          success: false,
          error: 'Invalid credentials',
          message: 'Email or password is incorrect',
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Error de conexión con Core
      console.error('[FiscalLogin] Core connection error:', error.message);
      res.status(503).json({
        success: false,
        error: 'Service unavailable',
        message: 'Unable to connect to authentication service',
        timestamp: new Date().toISOString()
      });
      return;
    }

    const { userId, email: userEmail, role } = coreResponse.data.data;

    // Verificar que el rol es fiscal o admin
    if (role !== 'fiscal' && role !== 'admin') {
      console.warn(JSON.stringify({
        type: 'auth',
        action: 'fiscal_login_denied',
        userId,
        email: userEmail,
        role,
        reason: 'invalid_role',
        requestId: req.requestId,
        timestamp: new Date().toISOString()
      }));

      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'This endpoint is only for fiscal and admin users',
        timestamp: new Date().toISOString()
      });
      return;
    }

    // Generar JWT token
    const token = jwtService.generateToken({
      userId,
      email: userEmail,
      role
    });

    // Guardar sesión en Redis
    await sessionService.saveSession(userId, {
      userId,
      email: userEmail,
      role,
      createdAt: new Date().toISOString()
    });

    // Log de login exitoso
    console.log(JSON.stringify({
      type: 'auth',
      action: 'fiscal_login_success',
      userId,
      email: userEmail,
      role,
      requestId: req.requestId,
      timestamp: new Date().toISOString()
    }));

    // Response exitoso
    const response: AuthResponse = {
      success: true,
      token,
      user: {
        userId,
        email: userEmail,
        role
      },
      expiresIn: jwtService.getExpiresIn()
    };

    res.status(200).json(response);
  } catch (error) {
    console.error('[FiscalLogin] Unexpected error:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: (error as Error).message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * POST /auth/external/callback (DEPRECATED - Mock OAuth2)
 * Manteni do para retrocompatibilidad con tests antiguos
 * Usar GET /auth/google/login + GET /auth/external/callback para OAuth2 real
 */
/*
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
*/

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
