import { env } from '../config/env.js';
import { HttpError } from './errors.js';

export function notFoundHandler(_request, _response, next) {
  next(new HttpError(404, 'NOT_FOUND', 'Ruta no encontrada.'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, _request, response, _next) {
  if (error instanceof HttpError) {
    if (error.retryAfterSeconds !== undefined) {
      response.set('Retry-After', String(error.retryAfterSeconds));
    }
    const body = { code: error.code, message: error.message };
    if (error.fields) {
      body.fields = error.fields;
    }
    response.status(error.status).json({ error: body });
    return;
  }

  if (error?.type === 'entity.parse.failed') {
    response.status(400).json({
      error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido.' },
    });
    return;
  }

  if (env.NODE_ENV !== 'test') {
    console.error('Error no controlado:', error?.message ?? error);
  }
  response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.' },
  });
}
