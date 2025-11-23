import passport from 'passport';
import { Strategy as GoogleStrategy, Profile, VerifyCallback } from 'passport-google-oauth20';

/**
 * Google OAuth2 Configuration
 * Sprint 3 - Day 12
 */

export interface GoogleOAuthConfig {
  clientID: string;
  clientSecret: string;
  callbackURL: string;
}

export const googleOAuthConfig: GoogleOAuthConfig = {
  clientID: process.env.GOOGLE_CLIENT_ID || '',
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  callbackURL: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/auth/external/callback'
};

/**
 * Información del usuario de Google OAuth
 * Esta interfaz contiene la información que viene de Google
 */
export interface GoogleUserInfo {
  googleId: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string;
  photo: string;
  accessToken: string;
  refreshToken: string;
}

/**
 * Validate OAuth configuration
 */
export function validateOAuthConfig(): boolean {
  if (!googleOAuthConfig.clientID || !googleOAuthConfig.clientSecret) {
    console.warn('[OAuth] ⚠️  Google OAuth2 not configured (missing CLIENT_ID or SECRET)');
    console.warn('[OAuth] OAuth endpoints will not be available');
    return false;
  }
  console.log('[OAuth] ✅ Google OAuth2 configured');
  console.log(`[OAuth] Callback URL: ${googleOAuthConfig.callbackURL}`);
  return true;
}

/**
 * Configure Passport with Google OAuth2 Strategy
 */
export function configurePassport(): void {
  // Google OAuth2 Strategy
  passport.use(
    new GoogleStrategy(
      {
        clientID: googleOAuthConfig.clientID,
        clientSecret: googleOAuthConfig.clientSecret,
        callbackURL: googleOAuthConfig.callbackURL,
        scope: ['profile', 'email']
      },
      (
        accessToken: string,
        refreshToken: string,
        profile: Profile,
        done: VerifyCallback
      ) => {
        // Esta función se llama después de que Google autentica al usuario
        // El perfil contiene la información del usuario de Google
        
        // Extraer información relevante
        const userInfo: GoogleUserInfo = {
          googleId: profile.id,
          email: profile.emails?.[0]?.value || '',
          name: profile.displayName,
          firstName: profile.name?.givenName || '',
          lastName: profile.name?.familyName || '',
          photo: profile.photos?.[0]?.value || '',
          accessToken,
          refreshToken
        };

        // Passport requiere llamar a done() con el usuario
        // null = no hay error
        // userInfo = datos del usuario autenticado
        // Usamos 'as any' porque el callback de auth.ts manejará el tipo correcto
        done(null, userInfo as any);
      }
    )
  );

  // Serializar usuario (guardar en sesión)
  // En nuestro caso no usamos sesiones de Passport, usamos JWT
  passport.serializeUser((user: any, done) => {
    done(null, user);
  });

  // Deserializar usuario (recuperar de sesión)
  passport.deserializeUser((user: any, done) => {
    done(null, user);
  });

  console.log('[OAuth] ✅ Passport configured with Google Strategy');
}

/**
 * Interface for Google user info returned by Passport
 */
export interface GoogleUserInfo {
  googleId: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string;
  photo: string;
  accessToken: string;
  refreshToken: string;
}
