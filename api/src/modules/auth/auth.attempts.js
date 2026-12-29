import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { HttpError } from '../../lib/errors.js';

const { LoginAttempt } = models;

export const ACCOUNT_MAX_FAILURES = 5;
export const ACCOUNT_LOCK_MINUTES = 15;
export const ACCOUNT_MAX_LOCKS = 3;
export const IP_MAX_FAILURES = 20;
export const IP_WINDOW_MINUTES = 15;
export const IP_LOCK_MINUTES = 15;

const MINUTE = 60 * 1000;

export function normalizeIdentifier(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
}

export function normalizeIp(ip) {
  const value = String(ip ?? '').trim().toLowerCase();
  if (!value) {
    return 'unknown';
  }
  return value.startsWith('::ffff:') ? value.slice(7) : value;
}

function retryAfterSeconds(until) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 1000));
}

function accountTemporaryLocked(until) {
  return new HttpError(
    429,
    'ACCOUNT_LOCKED',
    'Demasiados intentos fallidos. La cuenta está bloqueada temporalmente.',
    { retryAfterSeconds: retryAfterSeconds(until) },
  );
}

function accountPermanentlyLocked() {
  return new HttpError(
    423,
    'ACCOUNT_PERMANENTLY_LOCKED',
    'La cuenta está bloqueada hasta restablecer la contraseña o el PIN.',
  );
}

function ipRateLimited(until) {
  return new HttpError(429, 'IP_RATE_LIMITED', 'Demasiados intentos. Intenta de nuevo más tarde.', {
    retryAfterSeconds: retryAfterSeconds(until),
  });
}

async function findOrCreateForUpdate(scope, identifier, transaction) {
  let row = await LoginAttempt.findOne({
    where: { scope, identifier },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!row) {
    row = await LoginAttempt.create(
      {
        scope,
        identifier,
        failed_attempts: 0,
        lock_count: 0,
        locked_until: null,
        permanently_locked: false,
        window_started_at: null,
        updated_at: new Date(),
      },
      { transaction },
    );
  }
  return row;
}

export async function assertAccountAllowed(scope, identifier) {
  const row = await LoginAttempt.findOne({ where: { scope, identifier } });
  if (!row) {
    return;
  }
  const now = Date.now();
  if (row.permanently_locked) {
    throw accountPermanentlyLocked();
  }
  if (row.locked_until) {
    const until = new Date(row.locked_until).getTime();
    if (until > now) {
      throw accountTemporaryLocked(row.locked_until);
    }
    await row.update({ failed_attempts: 0, locked_until: null, updated_at: new Date() });
  }
}

export async function recordAccountFailure(scope, identifier) {
  return sequelize.transaction(async (transaction) => {
    const row = await findOrCreateForUpdate(scope, identifier, transaction);
    if (row.permanently_locked) {
      return { permanent: true };
    }

    const now = new Date();
    const failed = (row.failed_attempts ?? 0) + 1;
    if (failed < ACCOUNT_MAX_FAILURES) {
      row.failed_attempts = failed;
      row.updated_at = now;
      await row.save({ transaction });
      return { locked: false };
    }

    const lockCount = (row.lock_count ?? 0) + 1;
    row.failed_attempts = 0;
    row.lock_count = lockCount;
    row.updated_at = now;
    if (lockCount >= ACCOUNT_MAX_LOCKS) {
      row.permanently_locked = true;
      row.locked_until = null;
      await row.save({ transaction });
      return { permanent: true };
    }

    const until = new Date(now.getTime() + ACCOUNT_LOCK_MINUTES * MINUTE);
    row.locked_until = until;
    await row.save({ transaction });
    return { locked: true, lockedUntil: until };
  });
}

export async function clearAccountAttempts(scope, identifier) {
  await LoginAttempt.destroy({ where: { scope, identifier } });
}

export async function assertIpAllowed(ip) {
  const identifier = normalizeIp(ip);
  const row = await LoginAttempt.findOne({ where: { scope: 'ip', identifier } });
  if (!row) {
    return;
  }
  const now = Date.now();
  if (row.locked_until) {
    const until = new Date(row.locked_until).getTime();
    if (until > now) {
      throw ipRateLimited(row.locked_until);
    }
    await row.update({
      failed_attempts: 0,
      locked_until: null,
      window_started_at: null,
      updated_at: new Date(),
    });
    return;
  }
  if (
    row.window_started_at &&
    now - new Date(row.window_started_at).getTime() > IP_WINDOW_MINUTES * MINUTE
  ) {
    await row.update({ failed_attempts: 0, window_started_at: null, updated_at: new Date() });
  }
}

export async function recordIpFailure(ip) {
  const identifier = normalizeIp(ip);
  return sequelize.transaction(async (transaction) => {
    const row = await findOrCreateForUpdate('ip', identifier, transaction);
    const now = new Date();
    if (row.locked_until && new Date(row.locked_until).getTime() > now.getTime()) {
      return { locked: true, lockedUntil: row.locked_until };
    }

    let failed = row.failed_attempts ?? 0;
    if (
      !row.window_started_at ||
      now.getTime() - new Date(row.window_started_at).getTime() > IP_WINDOW_MINUTES * MINUTE ||
      (row.locked_until && new Date(row.locked_until).getTime() <= now.getTime())
    ) {
      failed = 0;
      row.window_started_at = now;
      row.locked_until = null;
    }

    failed += 1;
    row.updated_at = now;
    if (failed >= IP_MAX_FAILURES) {
      const until = new Date(now.getTime() + IP_LOCK_MINUTES * MINUTE);
      row.failed_attempts = 0;
      row.locked_until = until;
      row.window_started_at = null;
      await row.save({ transaction });
      return { locked: true, lockedUntil: until };
    }

    row.failed_attempts = failed;
    await row.save({ transaction });
    return { locked: false };
  });
}

export function accountTemporaryLockError(until) {
  return accountTemporaryLocked(until);
}

export function accountPermanentLockError() {
  return accountPermanentlyLocked();
}

export function ipRateLimitError(until) {
  return ipRateLimited(until);
}
