import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { hashToken, SESSION_DURATION_MS } from '../src/modules/auth/session.service.js';
import { normalizeIdentifier } from '../src/modules/auth/auth.attempts.js';
import { migrateFresh } from './helpers/database.js';
import {
  DEFAULT_PASSWORD,
  DEFAULT_PIN,
  clearAuthTables,
  createUser,
  createWorker,
  loginUser,
  loginWorker,
  sessionCookie,
} from './helpers/auth.js';

const { LoginAttempt, Session, User } = models;

async function expireAccountLock(scope, identifier) {
  await LoginAttempt.update(
    { locked_until: new Date(Date.now() - 1000) },
    { where: { scope, identifier } },
  );
}

describe('autenticación y sesiones', () => {
  let app;

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await clearAuthTables();
    app = createApp();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('inicia sesión de usuario con cookie HttpOnly y guarda solo el hash del token', async () => {
    const user = await createUser({ username: 'gerente' });
    const agent = request.agent(app);

    const response = await agent
      .post('/api/auth/login')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: { id: user.id, username: 'gerente', rol: 'gerente' },
    });
    expect(JSON.stringify(response.body)).not.toContain('password');
    expect(response.headers['set-cookie'][0]).toMatch(/getayco_session=/);
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(response.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect(response.headers['set-cookie'][0]).not.toMatch(/Secure/);

    const cookie = sessionCookie(response);
    const token = cookie.split('=')[1];
    const sessions = await Session.findAll();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].token_hash).not.toBe(token);
    expect(sessions[0].token_hash).toBe(hashToken(token));
    expect(sessions[0].user_id).toBe(user.id);
    expect(sessions[0].worker_id).toBeNull();
    const ttl = sessions[0].expires_at.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(SESSION_DURATION_MS - 60000);
    expect(ttl).toBeLessThanOrEqual(SESSION_DURATION_MS);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: { id: user.id, username: 'gerente', rol: 'gerente' } });

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);
    expect(await Session.count()).toBe(0);

    const reuse = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rechaza credenciales incorrectas o cuentas inactivas con un error genérico', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });
    await createUser({ username: 'inactivo', password: DEFAULT_PASSWORD, activo: false });

    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: 'contraseña-incorrecta' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ username: 'noexiste', password: 'contraseña-incorrecta' });
    const inactive = await request(app)
      .post('/api/auth/login')
      .send({ username: 'inactivo', password: DEFAULT_PASSWORD });

    for (const response of [wrong, unknown, inactive]) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: { code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.' },
      });
      expect(response.headers['set-cookie']).toBeUndefined();
    }
  });

  it('bloquea la cuenta 15 minutos a los 5 fallos y se desbloquea al expirar', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: 'gerente', password: 'incorrecta' });
      expect(response.status).toBe(401);
    }

    const fifth = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: 'incorrecta' });
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(Number(fifth.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(fifth.headers['retry-after'])).toBeLessThanOrEqual(900);

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(blocked.status).toBe(429);

    await expireAccountLock('user', normalizeIdentifier('gerente'));
    const recovered = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(recovered.status).toBe(200);
    expect(await LoginAttempt.findOne({ where: { scope: 'user' } })).toBeNull();
  });

  it('bloquea la cuenta hasta restablecer credenciales tras 3 bloqueos sin ingreso exitoso', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });
    const identifier = normalizeIdentifier('gerente');

    for (let block = 1; block <= 2; block += 1) {
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const response = await request(app)
          .post('/api/auth/login')
          .send({ username: 'gerente', password: 'incorrecta' });
        expect(response.status).toBe(attempt === 5 ? 429 : 401);
      }
      await expireAccountLock('user', identifier);
    }

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: 'gerente', password: 'incorrecta' });
      expect(response.status).toBe(401);
    }
    const thirdLock = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: 'incorrecta' });
    expect(thirdLock.status).toBe(423);
    expect(thirdLock.body.error.code).toBe('ACCOUNT_PERMANENTLY_LOCKED');

    const correct = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(correct.status).toBe(423);

    const row = await LoginAttempt.findOne({ where: { scope: 'user', identifier } });
    expect(row.lock_count).toBe(3);
    expect(row.permanently_locked).toBe(true);
  });

  it('inicia sesión de trabajador con nombre y PIN sin distinguir tildes ni mayúsculas', async () => {
    const worker = await createWorker({ nombre: 'José Pérez', pin: '4821' });

    const { agent, response } = await loginWorker(app, 'jose perez', '4821');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ worker: { id: worker.id, nombre: 'José Pérez' } });
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/);

    const session = await Session.findOne();
    expect(session.worker_id).toBe(worker.id);
    expect(session.user_id).toBeNull();

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ worker: { id: worker.id, nombre: 'José Pérez' } });

    const wrong = await loginWorker(app, 'José Pérez', '0000');
    expect(wrong.response.status).toBe(401);
    expect(wrong.response.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Nombre o PIN incorrectos.' },
    });
  });

  it('rechaza PIN con formato inválido y trabajador inactivo', async () => {
    await createWorker({ nombre: 'Ana', pin: DEFAULT_PIN });
    await createWorker({ nombre: 'Inactivo', pin: DEFAULT_PIN, activo: false });

    const invalid = await request(app)
      .post('/api/auth/worker-login')
      .send({ nombre: 'Ana', pin: '12' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const numeric = await request(app)
      .post('/api/auth/worker-login')
      .send({ nombre: 'Ana', pin: 1234 });
    expect(numeric.status).toBe(400);

    const inactive = await loginWorker(app, 'Inactivo', DEFAULT_PIN);
    expect(inactive.response.status).toBe(401);
  });

  it('limita los intentos fallidos por IP aunque cambie el usuario', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(app.get('trust proxy')).toBe(false);

    for (let attempt = 1; attempt <= 19; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: `intruso${attempt}`, password: 'incorrecta' });
      expect(response.status).toBe(401);
    }

    const twentieth = await request(app)
      .post('/api/auth/login')
      .send({ username: 'intruso20', password: 'incorrecta' });
    expect(twentieth.status).toBe(429);
    expect(twentieth.body.error.code).toBe('IP_RATE_LIMITED');
    expect(Number(twentieth.headers['retry-after'])).toBeGreaterThan(0);

    const validFromBlockedIp = await request(app)
      .post('/api/auth/login')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(validFromBlockedIp.status).toBe(429);

    const proxiedApp = createApp();
    proxiedApp.set('trust proxy', true);
    const otherIp = await request(proxiedApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(otherIp.status).toBe(200);

    const spoofedWithoutProxy = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.11')
      .send({ username: 'gerente', password: DEFAULT_PASSWORD });
    expect(spoofedWithoutProxy.status).toBe(429);
  });

  it('rechaza sesiones expiradas o de usuarios desactivados', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });
    const first = await loginUser(app);
    expect(first.response.status).toBe(200);
    await Session.update(
      { expires_at: new Date(Date.now() - 1000) },
      { where: { user_id: first.response.body.user.id } },
    );
    const expired = await first.agent.get('/api/auth/me');
    expect(expired.status).toBe(401);
    expect(await Session.count()).toBe(0);

    const second = await loginUser(app);
    await User.update({ activo: false }, { where: { id: second.response.body.user.id } });
    const inactive = await second.agent.get('/api/auth/me');
    expect(inactive.status).toBe(401);
  });

  it('exige sesión para /me y permite cambiar la propia contraseña revocando otras sesiones', async () => {
    await createUser({ username: 'gerente', password: DEFAULT_PASSWORD });
    await createWorker({ nombre: 'Ana', pin: DEFAULT_PIN });

    const noSession = await request(app).get('/api/auth/me');
    expect(noSession.status).toBe(401);

    const worker = await loginWorker(app, 'Ana');
    const forbidden = await worker.agent.post('/api/auth/change-password').send({
      current_password: DEFAULT_PASSWORD,
      new_password: 'nueva-clave-segura-456',
    });
    expect(forbidden.status).toBe(403);

    const first = await loginUser(app);
    const second = await loginUser(app);
    const wrongCurrent = await first.agent.post('/api/auth/change-password').send({
      current_password: 'incorrecta-actual',
      new_password: 'nueva-clave-segura-456',
    });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const weak = await first.agent.post('/api/auth/change-password').send({
      current_password: DEFAULT_PASSWORD,
      new_password: 'corta',
    });
    expect(weak.status).toBe(400);
    expect(weak.body.error.fields.new_password).toBeDefined();

    const changed = await first.agent.post('/api/auth/change-password').send({
      current_password: DEFAULT_PASSWORD,
      new_password: 'nueva-clave-segura-456',
    });
    expect(changed.status).toBe(204);

    expect((await first.agent.get('/api/auth/me')).status).toBe(200);
    expect((await second.agent.get('/api/auth/me')).status).toBe(401);

    const oldLogin = await loginUser(app, 'gerente', DEFAULT_PASSWORD);
    expect(oldLogin.response.status).toBe(401);
    const newLogin = await loginUser(app, 'gerente', 'nueva-clave-segura-456');
    expect(newLogin.response.status).toBe(200);
  });

  it('valida el cuerpo sin devolver los secretos recibidos', async () => {
    const secret = 'secreto-que-no-debe-salir-1234';
    const response = await request(app).post('/api/auth/login').send({
      username: '',
      password: secret,
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toHaveProperty('username');
    expect(JSON.stringify(response.body)).not.toContain(secret);

    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"username":');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');
  });
});
