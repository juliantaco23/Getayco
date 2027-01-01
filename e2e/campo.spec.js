import { expect, test } from '@playwright/test';
import {
  E2E_ACTIVITY_DESCRIPTION,
  E2E_CASE_NAME,
  E2E_PIN,
  E2E_STORAGE,
  E2E_WORKER_NAME,
  makePhotoPng,
} from './fixtures.js';

let sequelize;
let models;
let fixture;

test.beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_LOCAL_PATH = E2E_STORAGE;
  const database = await import('../api/src/db/sequelize.js');
  const modelsModule = await import('../api/src/models/index.js');
  sequelize = database.sequelize;
  models = modelsModule.default;

  const worker = await models.Worker.findOne({ where: { nombre: E2E_WORKER_NAME } });
  const caseRecord = await models.Case.findOne({ where: { codigo: 'CASO-E2E-001' } });
  fixture = { worker, caseRecord };
});

test.beforeEach(async () => {
  await models.File.destroy({ where: {} });
  await models.WorkSession.destroy({ where: {} });
  await models.Session.destroy({ where: {} });
  await models.LoginAttempt.destroy({ where: {} });
});

test.afterAll(async () => {
  await sequelize?.close();
});

async function submitSingleCaseReport(page, quantity) {
  await expect(page.getByRole('heading', { name: 'Elige el caso' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(E2E_CASE_NAME, 'u') }).click();
  await expect(page.getByRole('heading', { name: 'Cantidad' })).toBeVisible();
  await expect(page.getByLabel(/^Cantidad/u)).toHaveValue('');
  await page.getByLabel(/^Cantidad/u).fill(quantity);
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Fotos' })).toBeVisible();
  await expect(page.getByText('0 de 10 fotos')).toBeVisible();
  await page
    .getByLabel('Seleccionar fotos de galería')
    .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: makePhotoPng() });
  await expect(page.getByText('1 de 10 fotos')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: '¿Hubo novedad?' })).toBeVisible();
  await expect(page.getByLabel('Sí')).not.toBeChecked();
  await expect(page.getByLabel('No')).not.toBeChecked();
  await page.getByLabel('No').check();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(page.getByRole('heading', { name: 'Reporte enviado' })).toBeVisible();
}

test('reintenta el envío desde /campo sin duplicar la sesión ni la foto', async ({ page }) => {
  let failCreateOnce = true;
  let failFileOnce = true;
  const createBodies = [];
  const fileKeys = [];
  let logoutRequests = 0;

  page.on('request', (request) => {
    if (request.method() !== 'POST') {
      return;
    }
    const url = new URL(request.url());
    if (url.pathname === '/api/auth/logout') {
      logoutRequests += 1;
    }
    if (url.pathname === '/api/work-sessions') {
      createBodies.push(request.postDataJSON());
    }
    if (/^\/api\/work-sessions\/\d+\/files$/u.test(url.pathname)) {
      fileKeys.push(request.headers()['idempotency-key']);
    }
  });

  await page.route(/\/api\/work-sessions$/u, async (route) => {
    if (route.request().method() !== 'POST' || !failCreateOnce) {
      await route.continue();
      return;
    }
    failCreateOnce = false;
    await route.fetch();
    await route.abort('failed');
  });

  await page.route(/\/api\/work-sessions\/\d+\/files$/u, async (route) => {
    if (route.request().method() !== 'POST' || !failFileOnce) {
      await route.continue();
      return;
    }
    failFileOnce = false;
    await route.fetch();
    await route.abort('failed');
  });

  await page.goto('/campo');
  await expect(page.getByRole('heading', { name: 'Nombre y PIN' })).toBeVisible();
  await page.getByLabel(/^Nombre/u).fill(E2E_WORKER_NAME);
  await page.getByLabel(/^PIN/u).fill(E2E_PIN);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByRole('heading', { name: 'Elige el caso' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(E2E_CASE_NAME, 'u') }).click();

  await expect(page.getByRole('heading', { name: 'Cantidad' })).toBeVisible();
  await expect(page.getByText(E2E_ACTIVITY_DESCRIPTION)).toBeVisible();
  await expect(page.getByText('Unidad: M²')).toBeVisible();
  await page.getByLabel(/^Cantidad/u).fill('2,5');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Fotos' })).toBeVisible();
  await page
    .getByLabel('Seleccionar fotos de galería')
    .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: makePhotoPng() });
  await expect(page.getByText('1 de 10 fotos')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: '¿Hubo novedad?' })).toBeVisible();
  await page.getByLabel('No').check();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(page.getByText(E2E_CASE_NAME)).toBeVisible();
  await page.getByRole('button', { name: 'Enviar reporte' }).click();

  await expect(page.getByText('No pudimos enviar el reporte.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar envío' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reintentar envío' }).click();

  await expect(page.getByText('No pudimos enviar el reporte.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar envío' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reintentar envío' }).click();

  await expect(page.getByRole('heading', { name: 'Reporte enviado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Volver a mis casos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salir' })).toBeVisible();

  const sessions = await models.WorkSession.findAll();
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({
    case_id: fixture.caseRecord.id,
    worker_id: fixture.worker.id,
    estado: 'enviada',
    tiene_novedad: false,
    unidad: 'M²',
  });
  expect(String(sessions[0].cantidad)).toBe('2.50');

  const files = await models.File.findAll({ where: { session_id: sessions[0].id } });
  expect(files).toHaveLength(1);
  expect(files[0]).toMatchObject({
    tipo: 'foto',
    mime: 'image/jpeg',
    subido: true,
  });
  expect(files[0].bytes).toBeGreaterThan(0);

  expect(createBodies).toHaveLength(3);
  expect(new Set(createBodies.map((body) => body.client_uuid)).size).toBe(1);
  expect(createBodies[0]).toMatchObject({
    case_id: fixture.caseRecord.id,
    cantidad: '2.5',
    tiene_novedad: false,
  });
  expect(fileKeys).toHaveLength(2);
  expect(new Set(fileKeys).size).toBe(1);
  expect(fileKeys[0]).toMatch(/^[0-9a-f-]{36}$/iu);
  expect(logoutRequests).toBe(0);

  expect(await models.Session.count({ where: { worker_id: fixture.worker.id } })).toBe(1);
});

test('graba el audio de la novedad y lo envía junto con la foto', async ({ page }) => {
  await page.goto('/campo');
  await expect(page.getByRole('heading', { name: 'Nombre y PIN' })).toBeVisible();
  await page.getByLabel(/^Nombre/u).fill(E2E_WORKER_NAME);
  await page.getByLabel(/^PIN/u).fill(E2E_PIN);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByRole('heading', { name: 'Elige el caso' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(E2E_CASE_NAME, 'u') }).click();

  await expect(page.getByRole('heading', { name: 'Cantidad' })).toBeVisible();
  await page.getByLabel(/^Cantidad/u).fill('4');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Fotos' })).toBeVisible();
  await page
    .getByLabel('Seleccionar fotos de galería')
    .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: makePhotoPng() });
  await expect(page.getByText('1 de 10 fotos')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: '¿Hubo novedad?' })).toBeVisible();
  await page.getByLabel('Sí').check();
  await page.getByRole('button', { name: 'Grabar audio' }).click();
  await expect(page.getByRole('button', { name: 'Detener grabación' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Detener grabación' }).click();
  await expect(page.getByRole('button', { name: 'Regrabar audio' })).toBeVisible();
  await expect(page.getByLabel('Reproducir audio de la novedad')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(page.getByLabel('Audio de la novedad')).toBeVisible();
  await page.getByRole('button', { name: 'Enviar reporte' }).click();

  await expect(page.getByRole('heading', { name: 'Reporte enviado' })).toBeVisible();
  await expect(page.getByText('Tu sesión sigue activa.')).toBeVisible();

  const sessions = await models.WorkSession.findAll();
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({
    estado: 'enviada',
    tiene_novedad: true,
  });
  expect(await models.Session.count({ where: { worker_id: fixture.worker.id } })).toBe(1);
  const files = await models.File.findAll({
    where: { session_id: sessions[0].id },
    order: [['id', 'ASC']],
  });
  expect(files).toHaveLength(2);
  expect(files.map((file) => file.tipo)).toEqual(['foto', 'audio']);
  expect(files.every((file) => file.subido && file.bytes > 0)).toBe(true);
  expect(['audio/webm', 'audio/mp4']).toContain(files[1].mime);
});

test('registra dos reportes seguidos sin cerrar sesión y con identificadores nuevos', async ({
  page,
}) => {
  const createBodies = [];
  const fileKeys = [];
  let logoutRequests = 0;

  page.on('request', (request) => {
    if (request.method() !== 'POST') {
      return;
    }
    const url = new URL(request.url());
    if (url.pathname === '/api/auth/logout') {
      logoutRequests += 1;
    }
    if (url.pathname === '/api/work-sessions') {
      createBodies.push(request.postDataJSON());
    }
    if (/^\/api\/work-sessions\/\d+\/files$/u.test(url.pathname)) {
      fileKeys.push(request.headers()['idempotency-key']);
    }
  });

  await page.goto('/campo');
  await expect(page.getByRole('heading', { name: 'Nombre y PIN' })).toBeVisible();
  await page.getByLabel(/^Nombre/u).fill(E2E_WORKER_NAME);
  await page.getByLabel(/^PIN/u).fill(E2E_PIN);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await submitSingleCaseReport(page, '2,5');
  await page.getByRole('button', { name: 'Volver a mis casos' }).click();
  await expect(page.getByRole('heading', { name: 'Elige el caso' })).toBeVisible();
  await submitSingleCaseReport(page, '7');

  expect(await models.Session.count({ where: { worker_id: fixture.worker.id } })).toBe(1);
  expect(logoutRequests).toBe(0);

  const sessions = await models.WorkSession.findAll({
    where: { worker_id: fixture.worker.id },
    order: [['id', 'ASC']],
  });
  expect(sessions).toHaveLength(2);
  expect(sessions.every((session) => session.estado === 'enviada')).toBe(true);
  expect(String(sessions[0].cantidad)).toBe('2.50');
  expect(String(sessions[1].cantidad)).toBe('7.00');
  expect(new Set(sessions.map((session) => session.client_uuid)).size).toBe(2);

  expect(createBodies).toHaveLength(2);
  expect(createBodies[0].client_uuid).toMatch(/^[0-9a-f-]{36}$/iu);
  expect(createBodies[1].client_uuid).toMatch(/^[0-9a-f-]{36}$/iu);
  expect(createBodies[1].client_uuid).not.toBe(createBodies[0].client_uuid);

  expect(fileKeys).toHaveLength(2);
  expect(fileKeys.every((key) => /^[0-9a-f-]{36}$/iu.test(key))).toBe(true);
  expect(new Set(fileKeys).size).toBe(2);
});

test('cierra la sesión con Salir y pide confirmación si hay datos sin enviar', async ({ page }) => {
  await page.goto('/campo');
  await expect(page.getByRole('heading', { name: 'Nombre y PIN' })).toBeVisible();
  await page.getByLabel(/^Nombre/u).fill(E2E_WORKER_NAME);
  await page.getByLabel(/^PIN/u).fill(E2E_PIN);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByRole('heading', { name: 'Elige el caso' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(E2E_CASE_NAME, 'u') }).click();
  await expect(page.getByRole('heading', { name: 'Cantidad' })).toBeVisible();
  await page.getByLabel(/^Cantidad/u).fill('1');

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?');
    await dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Cantidad' })).toBeVisible();
  expect(await models.Session.count({ where: { worker_id: fixture.worker.id } })).toBe(1);

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('Tienes un reporte sin enviar. ¿Quieres salir y descartarlo?');
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Nombre y PIN' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salir' })).toHaveCount(0);
  await expect(page.getByLabel(/^Nombre/u)).toHaveValue('');
  expect(await models.Session.count({ where: { worker_id: fixture.worker.id } })).toBe(0);
});
