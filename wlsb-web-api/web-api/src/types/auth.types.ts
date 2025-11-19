/**
 * Tipos y interfaces para autenticación
 */

export interface JWTPayload {
  userId: string;
  email: string;
  role: 'bettor' | 'fiscal' | 'admin';
  iat?: number;
  exp?: number;
}

export interface SessionData {
  userId: string;
  email: string;
  role: 'bettor' | 'fiscal' | 'admin';
  createdAt: string;
}

export interface OAuth2CallbackRequest {
  code: string;
  state?: string;
}

export interface OAuth2UserInfo {
  id: string;
  email: string;
  name?: string;
  external_id: string;
}

export interface AuthResponse {
  success: boolean;
  token: string;
  user: {
    userId: string;
    email: string;
    role: string;
  };
  expiresIn: string;
}

export interface FiscalLoginRequest {
  email: string;
  password: string;
}

export interface ValidateUserRequest {
  email: string;
  password: string;
}

export interface ValidateUserResponse {
  success: boolean;
  data?: {
    userId: string;
    email: string;
    role: 'bettor' | 'fiscal' | 'admin';
  };
  error?: string;
}
