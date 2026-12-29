import { env } from '../../config/env.js';
import { forbidden, unauthenticated } from '../../lib/errors.js';
import { SESSION_COOKIE_NAME, resolveSession } from './session.service.js';

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) {
      continue;
    }
    const key = part.slice(0, separator).trim();
    if (!key) {
      continue;
    }
    const rawValue = part.slice(separator + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

export function setSessionCookie(response, token, expiresAt) {
  response.cookie(SESSION_COOKIE_NAME, token, {
    ...sessionCookieOptions(),
    expires: expiresAt,
  });
}

export function clearSessionCookie(response) {
  response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());
}

export function getSessionToken(request) {
  const cookies = parseCookies(request.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export async function attachAuth(request, _response, next) {
  request.auth = null;
  const token = getSessionToken(request);
  if (!token) {
    next();
    return;
  }

  const resolved = await resolveSession(token);
  if (!resolved) {
    next();
    return;
  }

  if (resolved.kind === 'user') {
    request.auth = {
      kind: 'user',
      id: resolved.principal.id,
      role: resolved.principal.rol,
      username: resolved.principal.username,
      sessionId: resolved.session.id,
    };
  } else {
    request.auth = {
      kind: 'worker',
      id: resolved.principal.id,
      role: 'trabajador',
      nombre: resolved.principal.nombre,
      sessionId: resolved.session.id,
    };
  }
  next();
}

export function requireAuth(request, _response, next) {
  if (!request.auth) {
    next(unauthenticated());
    return;
  }
  next();
}

export function requireRole(...roles) {
  return (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }
    if (!roles.includes(request.auth.role)) {
      next(forbidden());
      return;
    }
    next();
  };
}
