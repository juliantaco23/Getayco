import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import models from '../../models/index.js';

const { Session, User, Worker } = models;

export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
export const SESSION_COOKIE_NAME = 'getayco_session';

export function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function createSession({ userId = null, workerId = null }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
  const session = await Session.create({
    token_hash: hashToken(token),
    user_id: userId,
    worker_id: workerId,
    expires_at: expiresAt,
  });
  return { token, session, expiresAt };
}

export async function resolveSession(token) {
  if (!token) {
    return null;
  }
  const session = await Session.findOne({
    where: { token_hash: hashToken(token) },
    include: [
      { model: User, as: 'user' },
      { model: Worker, as: 'worker' },
    ],
  });
  if (!session) {
    return null;
  }
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await session.destroy();
    return null;
  }
  if (session.user_id) {
    if (!session.user || !session.user.activo) {
      return null;
    }
    return { session, kind: 'user', principal: session.user };
  }
  if (session.worker_id) {
    if (!session.worker || !session.worker.activo) {
      return null;
    }
    return { session, kind: 'worker', principal: session.worker };
  }
  return null;
}

export async function destroySession(sessionId) {
  if (sessionId) {
    await Session.destroy({ where: { id: sessionId } });
  }
}

export async function destroyUserSessions(userId, { exceptSessionId = null } = {}) {
  const where = { user_id: userId };
  if (exceptSessionId) {
    where.id = { [Op.ne]: exceptSessionId };
  }
  await Session.destroy({ where });
}

export async function destroyWorkerSessions(workerId) {
  await Session.destroy({ where: { worker_id: workerId } });
}
