export class ApiError extends Error {
  constructor(message, { status = 0, code = 'ERROR', fields = null, retryAfterSeconds = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const unauthorizedListeners = new Set();

export function subscribeUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized() {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

function parseRetryAfter(value) {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

export function isAbortError(error) {
  return error?.name === 'AbortError';
}

export async function apiRequest(
  path,
  { method = 'GET', body, formData, headers: extraHeaders, signal, auth = true } = {},
) {
  const headers = { Accept: 'application/json', ...extraHeaders };
  let requestBody;
  if (formData !== undefined) {
    requestBody = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: requestBody,
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiError(
      'No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.',
      { code: 'NETWORK_ERROR' },
    );
  }

  if (response.status === 204) {
    return null;
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const details = payload?.error;
    const error = new ApiError(
      details?.message ?? 'No se pudo completar la solicitud. Intenta de nuevo.',
      {
        status: response.status,
        code: details?.code ?? 'ERROR',
        fields: details?.fields ?? null,
        retryAfterSeconds: parseRetryAfter(response.headers?.get?.('Retry-After')),
      },
    );
    if (response.status === 401 && auth) {
      notifyUnauthorized();
    }
    throw error;
  }

  return payload;
}
