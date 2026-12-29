import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { normalizeIdentifier } from '../src/modules/auth/auth.attempts.js';
import { createFirstAdmin, recoverAdmin } from '../src/modules/users/user.service.js';
import { verifySecret } from '../src/modules/auth/password.js';
import { migrateFresh } from './helpers/database.js';
import { clearAuthTables, createUser, loginUser } from './helpers/auth.js';

const { LoginAttempt, Session, User } = models;
const ADMIN_PASSWORD = 'clave-admin-segura-123';
const NEW_PASSWORD = 'clave-recuperada-4567';

describe('creación y recuperación de administrador por consola', () => {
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

  it('crea el primer admin con hash argon2 y falla si ya existe un admin', async () => {
    await createUser({ username: 'gerente', rol: 'gerente' });

    const created = await createFirstAdmin({ username: 'admin', password: ADMIN_PASSWORD });
    expect(created).toEqual({
      id: expect.any(Number),
      username: 'admin',
      rol: 'admin',
      activo: true,
    });
    const stored = await User.findOne({ where: { username: 'admin' } });
    expect(stored.password_hash).toMatch(/^\$argon2id\$/u);
    expect(await verifySecret(ADMIN_PASSWORD, stored.password_hash)).toBe(true);

    await expect(
      createFirstAdmin({ username: 'otro-admin', password: ADMIN_PASSWORD }),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });

    const login = await loginUser(app, 'admin', ADMIN_PASSWORD);
    expect(login.response.status).toBe(200);
  });

  it('recupera un admin bloqueado restableciendo contraseña y limpiando bloqueos y sesiones', async () => {
    const admin = await createFirstAdmin({ username: 'admin', password: ADMIN_PASSWORD });
    const login = await loginUser(app, 'admin', ADMIN_PASSWORD);

    await LoginAttempt.create({
      scope: 'user',
      identifier: normalizeIdentifier('admin'),
      failed_attempts: 0,
      lock_count: 3,
      locked_until: null,
      permanently_locked: true,
      updated_at: new Date(),
    });
    expect((await loginUser(app, 'admin', ADMIN_PASSWORD)).response.status).toBe(423);

    const recovered = await recoverAdmin({ username: 'admin', newPassword: NEW_PASSWORD });
    expect(recovered.username).toBe('admin');
    expect(recovered.id).toBe(admin.id);
    expect(
      await LoginAttempt.findOne({
        where: { scope: 'user', identifier: normalizeIdentifier('admin') },
      }),
    ).toBeNull();
    expect(await Session.count({ where: { user_id: admin.id } })).toBe(0);
    expect((await login.agent.get('/api/auth/me')).status).toBe(401);

    const oldPassword = await loginUser(app, 'admin', ADMIN_PASSWORD);
    expect(oldPassword.response.status).toBe(401);
    const newPassword = await loginUser(app, 'admin', NEW_PASSWORD);
    expect(newPassword.response.status).toBe(200);

    const stored = await User.findByPk(admin.id);
    expect(await verifySecret(NEW_PASSWORD, stored.password_hash)).toBe(true);
  });

  it('no recupera usuarios inexistentes ni cuentas que no sean admin', async () => {
    await createUser({ username: 'gerente', rol: 'gerente' });

    await expect(
      recoverAdmin({ username: 'gerente', newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ status: 404, code: 'ADMIN_NOT_FOUND' });
    await expect(
      recoverAdmin({ username: 'noexiste', newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ status: 404, code: 'ADMIN_NOT_FOUND' });
  });
});
