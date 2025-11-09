import { SignedPayload } from './InternalTypes';

/**
 * JWS Header for signed tokens
 */
export interface JWSHeader {
  alg: 'RS256';
  typ: 'JWT';
  kid: string;
}

/**
 * JWS Payload (extends SignedPayload with JWT claims)
 */
export interface JWSPayload extends SignedPayload {
  iss: string;
  iat: number;
  exp: number;
  jti: string;
}

/**
 * JWKS Key format for public key distribution
 */
export interface JWKSKey {
  kty: 'RSA';
  use: 'sig';
  kid: string;
  alg: 'RS256';
  n: string;
  e: string;
}

/**
 * JWKS document containing public keys
 */
export interface JWKS {
  keys: JWKSKey[];
}
