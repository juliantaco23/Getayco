import models from '../../models/index.js';
import { HttpError, conflict, notFound } from '../../lib/errors.js';
import { hashSecret } from '../auth/password.js';
import { clearAccountAttempts, normalizeIdentifier } from '../auth/auth.attempts.js';
import { destroyUserSessions } from '../auth/session.service.js';

const { User } = models;

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    rol: user.rol,
    activo: Boolean(user.activo),
  };
}

async function createUserRecord({ username, password, rol }) {
  const existing = await User.findOne({ where: { username } });
  if (existing) {
    throw conflict('Ya existe un usuario con ese nombre de usuario.');
  }
  const passwordHash = await hashSecret(password);
  try {
    return await User.create({
      username,
      password_hash: passwordHash,
      rol,
      activo: true,
    });
  } catch (error) {
    if (error?.name === 'SequelizeUniqueConstraintError') {
      throw conflict('Ya existe un usuario con ese nombre de usuario.');
    }
    throw error;
  }
}

export async function listUsers() {
  const users = await User.findAll({
    attributes: ['id', 'username', 'rol', 'activo'],
    order: [['username', 'ASC']],
  });
  return users.map(publicUser);
}

export async function createUser({ username, password, rol }) {
  const user = await createUserRecord({ username, password, rol });
  return publicUser(user);
}

export async function updateUserActive({ actorId, targetId, activo }) {
  const user = await User.findByPk(targetId);
  if (!user) {
    throw notFound('Usuario no encontrado.');
  }
  if (user.id === actorId && !activo) {
    throw new HttpError(400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.');
  }
  await user.update({ activo });
  if (!activo) {
    await destroyUserSessions(user.id);
  }
  return publicUser(user);
}

export async function resetUserPassword({ targetId, newPassword }) {
  const user = await User.findByPk(targetId);
  if (!user) {
    throw notFound('Usuario no encontrado.');
  }
  const passwordHash = await hashSecret(newPassword);
  await user.update({ password_hash: passwordHash });
  await clearAccountAttempts('user', normalizeIdentifier(user.username));
  await destroyUserSessions(user.id);
}

export async function createFirstAdmin({ username, password }) {
  const existingAdmin = await User.findOne({ where: { rol: 'admin' } });
  if (existingAdmin) {
    throw conflict('Ya existe un usuario administrador.');
  }
  const user = await createUserRecord({ username, password, rol: 'admin' });
  return publicUser(user);
}

export async function recoverAdmin({ username, newPassword }) {
  const user = await User.findOne({ where: { username } });
  if (!user || user.rol !== 'admin') {
    throw new HttpError(
      404,
      'ADMIN_NOT_FOUND',
      'No se encontró un usuario administrador con ese nombre.',
    );
  }
  const passwordHash = await hashSecret(newPassword);
  await user.update({ password_hash: passwordHash });
  await clearAccountAttempts('user', normalizeIdentifier(user.username));
  await destroyUserSessions(user.id);
  return publicUser(user);
}

export { publicUser };
