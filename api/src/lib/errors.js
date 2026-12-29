export class HttpError extends Error {
  constructor(status, code, message, options = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function unauthenticated(message = 'Debes iniciar sesión.') {
  return new HttpError(401, 'UNAUTHENTICATED', message);
}

export function forbidden(message = 'No tienes permiso para realizar esta acción.') {
  return new HttpError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Recurso no encontrado.') {
  return new HttpError(404, 'NOT_FOUND', message);
}

export function conflict(message) {
  return new HttpError(409, 'CONFLICT', message);
}

export function validationError(fields) {
  return new HttpError(400, 'VALIDATION_ERROR', 'Datos inválidos.', { fields });
}
