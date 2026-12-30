import { vi } from 'vitest';

export function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const normalized = new Map(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return normalized.get(name.toLowerCase()) ?? null;
      },
    },
    async json() {
      return body;
    },
  };
}

export function emptyResponse(status = 204) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    async json() {
      throw new Error('La respuesta no tiene cuerpo.');
    },
  };
}

export function apiError(status, code, message, { fields, headers = {} } = {}) {
  return jsonResponse(
    {
      error: {
        code,
        message,
        ...(fields ? { fields } : {}),
      },
    },
    { status, headers },
  );
}

export function mockApi(handler) {
  const calls = [];
  const fetchMock = vi.fn(async (input, options = {}) => {
    const url = String(input);
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    const call = { url, method, body, options };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

export function callsTo(calls, method, url) {
  return calls.filter((call) => call.method === method && call.url === url);
}
