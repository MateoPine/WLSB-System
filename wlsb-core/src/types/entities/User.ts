import { UserRole } from '../enums';

/**
 * Interfaz de dominio para Usuario
 */
export interface IUser {
  id: string;
  email: string;
  external_id?: string;
  role: UserRole;
  created_at: Date;
}

/**
 * Datos para crear un usuario
 */
export interface ICreateUser {
  id?: string;
  email: string;
  external_id?: string;
  role?: UserRole;
}

/**
 * Datos para actualizar un usuario
 */
export interface IUpdateUser {
  email?: string;
  external_id?: string;
  role?: UserRole;
}
