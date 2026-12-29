import request from 'supertest';
import models from '../../src/models/index.js';
import { hashSecret } from '../../src/modules/auth/password.js';

const { User, Worker, Session, LoginAttempt } = models;

export const DEFAULT_PASSWORD = 'clave-segura-123';
export const DEFAULT_PIN = '1234';

export async function clearAuthTables() {
  await Session.destroy({ where: {} });
  await LoginAttempt.destroy({ where: {} });
  await Worker.destroy({ where: {} });
  await User.destroy({ where: {} });
}

export async function createUser({
  username = 'gerente',
  password = DEFAULT_PASSWORD,
  rol = 'gerente',
  activo = true,
} = {}) {
  return User.create({
    username,
    password_hash: await hashSecret(password),
    rol,
    activo,
  });
}

export async function createWorker({
  nombre = 'Ana Perez',
  pin = DEFAULT_PIN,
  activo = true,
} = {}) {
  return Worker.create({
    nombre,
    pin_hash: await hashSecret(pin),
    activo,
  });
}

export async function loginUser(app, username = 'gerente', password = DEFAULT_PASSWORD) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login').send({ username, password });
  return { agent, response };
}

export async function loginWorker(app, nombre = 'Ana Perez', pin = DEFAULT_PIN) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/worker-login').send({ nombre, pin });
  return { agent, response };
}

export function sessionCookie(response) {
  const header = response.headers['set-cookie'] ?? [];
  const value = header.find((cookie) => cookie.startsWith('getayco_session='));
  return value ? value.split(';')[0] : null;
}
