import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { normalizeIdentifier } from '../src/modules/auth/auth.attempts.js';
import { migrateFresh } from './helpers/database.js';
import {
  DEFAULT_PASSWORD,
  clearAuthTables,
  createUser,
  createWorker,
  loginUser,
  loginWorker,
} from './helpers/auth.js';

const { LoginAttempt, Session, User } = models;
const NEW_PASSWORD = 'nueva-clave-segura-456';

describe('gestión de usuarios', () => {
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

  it('exige autenticación y rol admin', async () => {
    await createUser({ username: 'admin', rol: 'admin' });
    await createUser({ username: 'gerente', rol: 'gerente' });
    await createWorker({ nombre: 'Ana' });

    const anonymous = await request(app).get('/api/users');
    expect(anonymous.status).toBe(401);

    const gerente = await loginUser(app, 'gerente');
    const gerenteList = await gerente.agent.get('/api/users');
    expect(gerenteList.status).toBe(403);
    expect(gerenteList.body.error.code).toBe('FORBIDDEN');
    const gerenteCreate = await gerente.agent
      .post('/api/users')
      .send({ username: 'otro', password: NEW_PASSWORD, rol: 'gerente' });
    expect(gerenteCreate.status).toBe(403);

    const worker = await loginWorker(app, 'Ana');
    const workerList = await worker.agent.get('/api/users');
    expect(workerList.status).toBe(403);

    const admin = await loginUser(app, 'admin');
    const adminList = await admin.agent.get('/api/users');
    expect(adminList.status).toBe(200);
    expect(adminList.body.users).toHaveLength(2);
    for (const user of adminList.body.users) {
      expect(Object.keys(user).sort()).toEqual(['activo', 'id', 'rol', 'username']);
    }
  });

  it('permite al admin crear usuarios, valida datos y no expone hashes', async () => {
    await createUser({ username: 'admin', rol: 'admin' });
    const admin = await loginUser(app, 'admin');

    const created = await admin.agent
      .post('/api/users')
      .send({ username: 'nuevo.gerente', password: NEW_PASSWORD, rol: 'gerente' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      user: {
        id: expect.any(Number),
        username: 'nuevo.gerente',
        rol: 'gerente',
        activo: true,
      },
    });
    expect(JSON.stringify(created.body)).not.toContain('password');
    const stored = await User.findOne({ where: { username: 'nuevo.gerente' } });
    expect(stored.password_hash).toMatch(/^\$argon2id\$/u);
    expect(stored.password_hash).not.toContain(NEW_PASSWORD);

    const duplicate = await admin.agent
      .post('/api/users')
      .send({ username: 'NUEVO.GERENTE', password: NEW_PASSWORD, rol: 'gerente' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    const weak = await admin.agent
      .post('/api/users')
      .send({ username: 'otro', password: 'corta', rol: 'gerente' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.fields.password).toBeDefined();

    const badRole = await admin.agent
      .post('/api/users')
      .send({ username: 'otro', password: NEW_PASSWORD, rol: 'trabajador' });
    expect(badRole.status).toBe(400);
    expect(badRole.body.error.fields.rol).toBeDefined();

    const badUsername = await admin.agent
      .post('/api/users')
      .send({ username: 'con espacio', password: NEW_PASSWORD, rol: 'gerente' });
    expect(badUsername.status).toBe(400);
    expect(badUsername.body.error.fields.username).toBeDefined();
  });

  it('permite desactivar y reactivar usuarios, revocando sesiones, sin desactivarse a sí mismo', async () => {
    const adminUser = await createUser({ username: 'admin', rol: 'admin' });
    await createUser({ username: 'objetivo', rol: 'gerente' });
    const admin = await loginUser(app, 'admin');
    const target = await loginUser(app, 'objetivo');
    const targetId = target.response.body.user.id;

    const self = await admin.agent.patch(`/api/users/${adminUser.id}`).send({ activo: false });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');

    const deactivated = await admin.agent
      .patch(`/api/users/${targetId}`)
      .send({ activo: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.user.activo).toBe(false);
    expect(await Session.count({ where: { user_id: targetId } })).toBe(0);
    expect((await target.agent.get('/api/auth/me')).status).toBe(401);
    expect((await loginUser(app, 'objetivo')).response.status).toBe(401);

    const reactivated = await admin.agent
      .patch(`/api/users/${targetId}`)
      .send({ activo: true });
    expect(reactivated.status).toBe(200);
    expect((await loginUser(app, 'objetivo')).response.status).toBe(200);

    const missing = await admin.agent.patch('/api/users/999999').send({ activo: false });
    expect(missing.status).toBe(404);
    const invalid = await admin.agent.patch(`/api/users/${targetId}`).send({ activo: 'no' });
    expect(invalid.status).toBe(400);
    const badId = await admin.agent.patch('/api/users/abc').send({ activo: false });
    expect(badId.status).toBe(400);
  });

  it('restablece contraseña, revoca sesiones y desbloquea la cuenta', async () => {
    await createUser({ username: 'admin', rol: 'admin' });
    const targetUser = await createUser({ username: 'objetivo', rol: 'gerente' });
    const admin = await loginUser(app, 'admin');
    const target = await loginUser(app, 'objetivo');

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ username: 'objetivo', password: 'incorrecta' });
    }
    const identifier = normalizeIdentifier('objetivo');
    expect(
      (await LoginAttempt.findOne({ where: { scope: 'user', identifier } })).locked_until,
    ).toBeInstanceOf(Date);

    const gerente = target.agent;
    const forbidden = await gerente
      .post(`/api/users/${targetUser.id}/reset-password`)
      .send({ new_password: NEW_PASSWORD });
    expect(forbidden.status).toBe(403);

    const anonymous = await request(app)
      .post(`/api/users/${targetUser.id}/reset-password`)
      .send({ new_password: NEW_PASSWORD });
    expect(anonymous.status).toBe(401);

    const reset = await admin.agent
      .post(`/api/users/${targetUser.id}/reset-password`)
      .send({ new_password: NEW_PASSWORD });
    expect(reset.status).toBe(204);
    expect(await LoginAttempt.findOne({ where: { scope: 'user', identifier } })).toBeNull();
    expect(await Session.count({ where: { user_id: targetUser.id } })).toBe(0);
    expect((await target.agent.get('/api/auth/me')).status).toBe(401);

    expect((await loginUser(app, 'objetivo', DEFAULT_PASSWORD)).response.status).toBe(401);
    expect((await loginUser(app, 'objetivo', NEW_PASSWORD)).response.status).toBe(200);

    const weak = await admin.agent
      .post(`/api/users/${targetUser.id}/reset-password`)
      .send({ new_password: 'corta' });
    expect(weak.status).toBe(400);
    const missing = await admin.agent
      .post('/api/users/999999/reset-password')
      .send({ new_password: NEW_PASSWORD });
    expect(missing.status).toBe(404);
  });
});
