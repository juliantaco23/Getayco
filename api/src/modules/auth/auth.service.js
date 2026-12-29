import models from '../../models/index.js';
import { HttpError, unauthenticated } from '../../lib/errors.js';
import { hashSecret, verifyAgainstDummy, verifySecret } from './password.js';
import {
  assertAccountAllowed,
  assertIpAllowed,
  clearAccountAttempts,
  normalizeIdentifier,
  recordAccountFailure,
  recordIpFailure,
  accountPermanentLockError,
  accountTemporaryLockError,
  ipRateLimitError,
} from './auth.attempts.js';
import {
  createSession,
  destroySession,
  destroyUserSessions,
} from './session.service.js';

const { User, Worker } = models;

async function recordFailure({ scope, identifier, ip, message }) {
  const ipResult = await recordIpFailure(ip);
  const accountResult = await recordAccountFailure(scope, identifier);
  if (ipResult.locked) {
    throw ipRateLimitError(ipResult.lockedUntil);
  }
  if (accountResult.permanent) {
    throw accountPermanentLockError();
  }
  if (accountResult.locked) {
    throw accountTemporaryLockError(accountResult.lockedUntil);
  }
  throw new HttpError(401, 'INVALID_CREDENTIALS', message);
}

export async function loginUser({ username, password, ip }) {
  await assertIpAllowed(ip);
  const identifier = normalizeIdentifier(username);
  await assertAccountAllowed('user', identifier);

  const user = await User.findOne({ where: { username } });
  let valid = false;
  if (user) {
    valid = await verifySecret(password, user.password_hash);
  } else {
    await verifyAgainstDummy(password);
  }

  if (!user || !valid || !user.activo) {
    await recordFailure({
      scope: 'user',
      identifier,
      ip,
      message: 'Usuario o contraseña incorrectos.',
    });
  }

  await clearAccountAttempts('user', identifier);
  const { token, expiresAt } = await createSession({ userId: user.id });
  return {
    token,
    expiresAt,
    body: { user: { id: user.id, username: user.username, rol: user.rol } },
  };
}

export async function loginWorker({ nombre, pin, ip }) {
  await assertIpAllowed(ip);
  const identifier = normalizeIdentifier(nombre);
  await assertAccountAllowed('worker', identifier);

  const worker = await Worker.findOne({ where: { nombre } });
  let valid = false;
  if (worker) {
    valid = await verifySecret(pin, worker.pin_hash);
  } else {
    await verifyAgainstDummy(pin);
  }

  if (!worker || !valid || !worker.activo) {
    await recordFailure({
      scope: 'worker',
      identifier,
      ip,
      message: 'Nombre o PIN incorrectos.',
    });
  }

  await clearAccountAttempts('worker', identifier);
  const { token, expiresAt } = await createSession({ workerId: worker.id });
  return {
    token,
    expiresAt,
    body: { worker: { id: worker.id, nombre: worker.nombre } },
  };
}

export async function logout(sessionId) {
  if (sessionId) {
    await destroySession(sessionId);
  }
}

export async function changePassword({ userId, sessionId, currentPassword, newPassword }) {
  const user = await User.findByPk(userId);
  if (!user || !user.activo) {
    throw unauthenticated();
  }
  const valid = await verifySecret(currentPassword, user.password_hash);
  if (!valid) {
    throw new HttpError(
      400,
      'INVALID_CURRENT_PASSWORD',
      'La contraseña actual no es correcta.',
    );
  }
  const passwordHash = await hashSecret(newPassword);
  await user.update({ password_hash: passwordHash });
  await clearAccountAttempts('user', normalizeIdentifier(user.username));
  await destroyUserSessions(user.id, { exceptSessionId: sessionId });
}

export function currentIdentity(auth) {
  if (auth.kind === 'user') {
    return { user: { id: auth.id, username: auth.username, rol: auth.role } };
  }
  return { worker: { id: auth.id, nombre: auth.nombre } };
}
