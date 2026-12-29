import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { normalizeIdentifier } from '../src/modules/auth/auth.attempts.js';
import { migrateFresh } from './helpers/database.js';
import {
  DEFAULT_PIN,
  clearAuthTables,
  createUser,
  createWorker,
  loginUser,
  loginWorker,
} from './helpers/auth.js';

const { LoginAttempt, Session, Worker } = models;
const NEW_PIN = '9876';

describe('gestión de trabajadores', () => {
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

  it('exige autenticación y permite solo a admin o gerente', async () => {
    await createUser({ username: 'admin', rol: 'admin' });
    await createUser({ username: 'gerente', rol: 'gerente' });
    await createWorker({ nombre: 'Ana' });

    const anonymous = await request(app).get('/api/workers');
    expect(anonymous.status).toBe(401);

    const worker = await loginWorker(app, 'Ana');
    expect((await worker.agent.get('/api/workers')).status).toBe(403);
    expect(
      (
        await worker.agent
          .post('/api/workers')
          .send({ nombre: 'Otro', pin: NEW_PIN })
      ).status,
    ).toBe(403);

    const gerente = await loginUser(app, 'gerente');
    const list = await gerente.agent.get('/api/workers');
    expect(list.status).toBe(200);
    expect(list.body.workers).toEqual([
      { id: expect.any(Number), nombre: 'Ana', activo: true },
    ]);

    const admin = await loginUser(app, 'admin');
    expect((await admin.agent.get('/api/workers')).status).toBe(200);
  });

  it('crea trabajadores con PIN de 4 dígitos sin exponer el hash', async () => {
    await createUser({ username: 'gerente', rol: 'gerente' });
    const gerente = await loginUser(app, 'gerente');

    const created = await gerente.agent
      .post('/api/workers')
      .send({ nombre: 'Luis Gómez', pin: '0421' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      worker: { id: expect.any(Number), nombre: 'Luis Gómez', activo: true },
    });
    expect(JSON.stringify(created.body)).not.toContain('pin');
    const stored = await Worker.findOne({ where: { nombre: 'Luis Gómez' } });
    expect(stored.pin_hash).toMatch(/^\$argon2id\$/u);
    expect(stored.pin_hash).not.toContain('0421');

    const duplicate = await gerente.agent
      .post('/api/workers')
      .send({ nombre: 'LUIS GOMEZ', pin: NEW_PIN });
    expect(duplicate.status).toBe(409);

    for (const pin of ['123', '12a4', '12345', 1234]) {
      const invalid = await gerente.agent
        .post('/api/workers')
        .send({ nombre: `Trabajador ${String(pin)}`, pin });
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.fields.pin).toBeDefined();
    }

    const emptyName = await gerente.agent
      .post('/api/workers')
      .send({ nombre: '   ', pin: NEW_PIN });
    expect(emptyName.status).toBe(400);
  });

  it('edita, desactiva y reactiva trabajadores revocando sus sesiones', async () => {
    await createUser({ username: 'gerente', rol: 'gerente' });
    const worker = await createWorker({ nombre: 'Ana', pin: DEFAULT_PIN });
    const gerente = await loginUser(app, 'gerente');
    const workerLogin = await loginWorker(app, 'Ana');

    const renamed = await gerente.agent
      .patch(`/api/workers/${worker.id}`)
      .send({ nombre: 'Ana María' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.worker.nombre).toBe('Ana María');

    const deactivated = await gerente.agent
      .patch(`/api/workers/${worker.id}`)
      .send({ activo: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.worker.activo).toBe(false);
    expect(await Session.count({ where: { worker_id: worker.id } })).toBe(0);
    expect((await workerLogin.agent.get('/api/auth/me')).status).toBe(401);
    expect((await loginWorker(app, 'Ana María', DEFAULT_PIN)).response.status).toBe(401);

    const reactivated = await gerente.agent
      .patch(`/api/workers/${worker.id}`)
      .send({ activo: true });
    expect(reactivated.status).toBe(200);
    expect((await loginWorker(app, 'Ana María', DEFAULT_PIN)).response.status).toBe(200);

    const empty = await gerente.agent.patch(`/api/workers/${worker.id}`).send({});
    expect(empty.status).toBe(400);
    const missing = await gerente.agent.patch('/api/workers/999999').send({ activo: false });
    expect(missing.status).toBe(404);
  });

  it('restablece el PIN, revoca sesiones y desbloquea la cuenta', async () => {
    await createUser({ username: 'gerente', rol: 'gerente' });
    const worker = await createWorker({ nombre: 'Ana', pin: DEFAULT_PIN });
    const gerente = await loginUser(app, 'gerente');
    const workerLogin = await loginWorker(app, 'Ana');

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await request(app)
        .post('/api/auth/worker-login')
        .send({ nombre: 'Ana', pin: '0000' });
    }
    const identifier = normalizeIdentifier('Ana');
    expect(
      (await LoginAttempt.findOne({ where: { scope: 'worker', identifier } })).locked_until,
    ).toBeInstanceOf(Date);

    const reset = await gerente.agent
      .post(`/api/workers/${worker.id}/reset-pin`)
      .send({ pin: NEW_PIN });
    expect(reset.status).toBe(204);
    expect(await LoginAttempt.findOne({ where: { scope: 'worker', identifier } })).toBeNull();
    expect(await Session.count({ where: { worker_id: worker.id } })).toBe(0);
    expect((await workerLogin.agent.get('/api/auth/me')).status).toBe(401);

    expect((await loginWorker(app, 'Ana', DEFAULT_PIN)).response.status).toBe(401);
    expect((await loginWorker(app, 'Ana', NEW_PIN)).response.status).toBe(200);

    const invalid = await gerente.agent
      .post(`/api/workers/${worker.id}/reset-pin`)
      .send({ pin: '12' });
    expect(invalid.status).toBe(400);
    const missing = await gerente.agent
      .post('/api/workers/999999/reset-pin')
      .send({ pin: NEW_PIN });
    expect(missing.status).toBe(404);
  });
});
