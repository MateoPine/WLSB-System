/**
 * Respuesta genérica de éxito
 */
export interface ISuccessResponse<T = any> {
  success: true;
  data: T;
  message?: string;
}

/**
 * Respuesta genérica de error
 */
export interface IErrorResponse {
  success: false;
  error: string;
  code?: string;
  details?: any;
}

/**
 * Union type para respuestas API
 */
export type IApiResponse<T = any> = ISuccessResponse<T> | IErrorResponse;
