import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { createLocalStorage } from '../src/storage/local-storage.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker, loginUser, loginWorker } from './helpers/auth.js';
import { clearBusinessTables, createCatalogItem } from './helpers/business.js';

const { Case, CaseActivity, CaseWorker, CatalogItem, File, WorkSession, WorkSessionCorrection } =
  models;

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x11)]);

function binaryParser(response, callback) {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

function binaryRequest(test) {
  return test.buffer(true).parse(binaryParser);
}

describe('sesiones enviadas para admin y gerente', () => {
  let app;
  let manager;
  let admin;
  let worker;
  let managerAgent;
  let adminAgent;
  let workerAgent;
  let itemA;
  let itemB;
  let caseA;
  let caseB;
  let caseCounter = 0;
  let storage;

  async function createCaseRecord({ workerId = worker.id, activityIds = [itemA.id, itemB.id] } = {}) {
    caseCounter += 1;
    const record = await Case.create({
      contract_id: 1,
      codigo: `CASO-ADMIN-${caseCounter}`,
      nombre: `Caso administrativo ${caseCounter}`,
      lugar: 'Obra administrativa',
      created_by: manager.id,
    });
    await CaseActivity.bulkCreate(
      activityIds.map((catalogItemId) => ({
        case_id: record.id,
        catalog_item_id: catalogItemId,
      })),
    );
    await CaseWorker.create({ case_id: record.id, worker_id: workerId });
    return record;
  }

  async function createSession({
    caseRecord = caseA,
    item = itemA,
    unidad = item.unidad,
    cantidad = '2.50',
    estado = 'enviada',
    created_at = new Date(),
    voided_by = null,
    voided_at = null,
  } = {}) {
    return WorkSession.create({
      case_id: caseRecord.id,
      worker_id: worker.id,
      catalog_item_id: item.id,
      unidad,
      cantidad,
      tiene_novedad: false,
      client_uuid: randomUUID(),
      estado,
      created_at,
      voided_by,
      voided_at,
    });
  }

  async function attachFile(session, { buffer = JPEG, mime = 'image/jpeg', tipo = 'foto' } = {}) {
    const key = `sessions/${session.id}/${randomUUID()}`;
    await storage.put(key, buffer, mime);
    return File.create({
      session_id: session.id,
      tipo,
      storage_key: key,
      mime,
      bytes: buffer.length,
      subido: true,
    });
  }

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await clearBusinessTables();
    storage = createLocalStorage(env.STORAGE_LOCAL_PATH);
    app = createApp();
    manager = await createUser({ username: 'gerente', rol: 'gerente' });
    admin = await createUser({ username: 'admin', rol: 'admin' });
    worker = await createWorker({ nombre: 'Trabajador Uno', pin: '1234' });
    managerAgent = (await loginUser(app, 'gerente')).agent;
    adminAgent = (await loginUser(app, 'admin')).agent;
    workerAgent = (await loginWorker(app, 'Trabajador Uno', '1234')).agent;
    itemA = await createCatalogItem({
      codigo: 'A-001',
      descripcion: 'Actividad A',
      unidad: 'M2',
    });
    itemB = await createCatalogItem({
      codigo: 'B-002',
      descripcion: 'Actividad B',
      unidad: 'UN',
    });
    caseA = await createCaseRecord();
    caseB = await createCaseRecord();
  });

  afterAll(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await sequelize.close();
  });

  it('exige admin o gerente en todos los endpoints, incluido el contenido de archivos', async () => {
    const session = await createSession();
    const file = await attachFile(session);
    const listUrl = `/api/cases/${caseA.id}/sessions`;
    const sessionUrl = `${listUrl}/${session.id}`;
    const contentUrl = `${sessionUrl}/files/${file.id}/content`;

    for (const url of [listUrl, contentUrl]) {
      expect((await request(app).get(url)).status).toBe(401);
      expect((await workerAgent.get(url)).status).toBe(403);
    }
    for (const [method, url] of [
      ['patch', sessionUrl],
      ['post', `${sessionUrl}/void`],
    ]) {
      expect((await request(app)[method](url).send({})).status).toBe(401);
      expect((await workerAgent[method](url).send({})).status).toBe(403);
    }

    expect((await adminAgent.get(listUrl)).status).toBe(200);
    expect((await managerAgent.get(contentUrl)).status).toBe(200);
  });

  it('lista solo sesiones enviadas del caso y calcula totales sin borradores ni anuladas', async () => {
    const first = await createSession({ cantidad: '2.50' });
    const second = await createSession({ cantidad: '1.25' });
    const otherActivity = await createSession({ item: itemB, cantidad: '4.00' });
    const otherUnit = await createSession({
      item: itemA,
      unidad: 'GL',
      cantidad: '1.00',
    });
    const voided = await createSession({
      item: itemA,
      cantidad: '99.00',
      voided_by: manager.id,
      voided_at: new Date(),
    });
    await createSession({ item: itemA, cantidad: '50.00', estado: 'borrador' });
    await createSession({ caseRecord: caseB, cantidad: '8.00' });
    await attachFile(voided);

    const response = await managerAgent.get(`/api/cases/${caseA.id}/sessions`);
    expect(response.status).toBe(200);
    expect(response.body.sessions.map((session) => session.id)).toEqual([
      first.id,
      second.id,
      otherActivity.id,
      otherUnit.id,
      voided.id,
    ]);
    expect(response.body.sessions.find((session) => session.id === voided.id)).toMatchObject({
      anulada: true,
      anulada_por: { id: manager.id, username: 'gerente' },
      archivos: [{ tipo: 'foto', mime: 'image/jpeg', bytes: JPEG.length }],
    });
    expect(JSON.stringify(response.body)).not.toContain('storage_key');
    expect(JSON.stringify(response.body)).not.toContain('precio');
    expect(JSON.stringify(response.body)).not.toContain('http');

    expect(response.body.totals).toEqual([
      {
        catalog_item_id: itemA.id,
        codigo: 'A-001',
        descripcion: 'Actividad A',
        unidad: 'GL',
        cantidad: '1.00',
      },
      {
        catalog_item_id: itemA.id,
        codigo: 'A-001',
        descripcion: 'Actividad A',
        unidad: 'M2',
        cantidad: '3.75',
      },
      {
        catalog_item_id: itemB.id,
        codigo: 'B-002',
        descripcion: 'Actividad B',
        unidad: 'UN',
        cantidad: '4.00',
      },
    ]);

    await Case.update({ deleted_at: new Date() }, { where: { id: caseA.id } });
    expect((await managerAgent.get(`/api/cases/${caseA.id}/sessions`)).status).toBe(404);
    expect((await managerAgent.get('/api/cases/999999/sessions')).status).toBe(404);
  });

  it('corrige actividad y cantidad, conserva anteriores y acumula historial', async () => {
    const session = await createSession({ item: itemA, cantidad: '2.50' });
    const before = Date.now();
    const corrected = await managerAgent
      .patch(`/api/cases/${caseA.id}/sessions/${session.id}`)
      .send({ catalog_item_id: itemB.id, cantidad: '3,75' });
    expect(corrected.status).toBe(200);
    expect(corrected.body.session).toMatchObject({
      id: session.id,
      cantidad: '3.75',
      unidad: 'UN',
      actividad: { id: itemB.id, codigo: 'B-002', descripcion: 'Actividad B' },
    });
    expect(corrected.body.session.correcciones).toHaveLength(1);
    expect(corrected.body.session.correcciones[0]).toMatchObject({
      corregida_por: { id: manager.id, username: 'gerente' },
      anterior: {
        catalog_item_id: itemA.id,
        codigo: 'A-001',
        descripcion: 'Actividad A',
        unidad: 'M2',
        cantidad: '2.50',
      },
      nueva: {
        catalog_item_id: itemB.id,
        codigo: 'B-002',
        descripcion: 'Actividad B',
        unidad: 'UN',
        cantidad: '3.75',
      },
    });
    const correctedAt = new Date(corrected.body.session.correcciones[0].corregida_at);
    expect(correctedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(correctedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);

    const stored = await WorkSession.findByPk(session.id);
    expect(stored.cantidad).toBe('3.75');
    expect(stored.catalog_item_id).toBe(itemB.id);
    expect(stored.edited_by).toBe(manager.id);
    expect(stored.edited_at).toBeInstanceOf(Date);

    await CatalogItem.update(
      { descripcion: 'Actividad B renombrada' },
      { where: { id: itemB.id } },
    );
    const second = await adminAgent
      .patch(`/api/cases/${caseA.id}/sessions/${session.id}`)
      .send({ catalog_item_id: itemA.id, cantidad: '1.00' });
    expect(second.status).toBe(200);
    expect(second.body.session.correcciones).toHaveLength(2);
    expect(second.body.session.correcciones[0].nueva.descripcion).toBe('Actividad B');
    expect(second.body.session.correcciones[1]).toMatchObject({
      corregida_por: { id: admin.id, username: 'admin' },
      anterior: {
        codigo: 'B-002',
        descripcion: 'Actividad B renombrada',
        unidad: 'UN',
        cantidad: '3.75',
      },
      nueva: {
        codigo: 'A-001',
        descripcion: 'Actividad A',
        unidad: 'M2',
        cantidad: '1.00',
      },
    });
    expect(await WorkSessionCorrection.count({ where: { work_session_id: session.id } })).toBe(2);
    const afterCorrection = await WorkSession.findByPk(session.id);
    expect(afterCorrection.edited_by).toBe(admin.id);
  });

  it('rechaza correcciones inválidas, sin cambios, de borradores o de sesiones anuladas', async () => {
    const sent = await createSession({ item: itemA, cantidad: '2.50' });
    const draft = await createSession({ estado: 'borrador' });
    const voided = await createSession({
      voided_by: manager.id,
      voided_at: new Date(),
    });
    const otherCaseSession = await createSession({ caseRecord: caseB });

    const notInCase = await managerAgent
      .patch(`/api/cases/${caseA.id}/sessions/${sent.id}`)
      .send({ catalog_item_id: 999999, cantidad: '3.00' });
    expect(notInCase.status).toBe(400);
    expect(notInCase.body.error.fields.catalog_item_id).toEqual(expect.any(String));

    for (const cantidad of ['0', '-1', '1.234', 'texto']) {
      const invalid = await managerAgent
        .patch(`/api/cases/${caseA.id}/sessions/${sent.id}`)
        .send({ catalog_item_id: itemA.id, cantidad });
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.fields.cantidad).toEqual(expect.any(String));
    }

    const same = await managerAgent
      .patch(`/api/cases/${caseA.id}/sessions/${sent.id}`)
      .send({ catalog_item_id: itemA.id, cantidad: '2.50' });
    expect(same.status).toBe(400);

    const extra = await managerAgent
      .patch(`/api/cases/${caseA.id}/sessions/${sent.id}`)
      .send({ catalog_item_id: itemB.id, cantidad: '3.00', edited_by: admin.id });
    expect(extra.status).toBe(400);

    expect(
      (
        await managerAgent
          .patch(`/api/cases/${caseA.id}/sessions/${draft.id}`)
          .send({ catalog_item_id: itemB.id, cantidad: '3.00' })
      ).status,
    ).toBe(404);
    expect(
      (
        await managerAgent
          .patch(`/api/cases/${caseA.id}/sessions/${voided.id}`)
          .send({ catalog_item_id: itemB.id, cantidad: '3.00' })
      ).status,
    ).toBe(409);
    expect(
      (
        await managerAgent
          .patch(`/api/cases/${caseA.id}/sessions/${otherCaseSession.id}`)
          .send({ catalog_item_id: itemB.id, cantidad: '3.00' })
      ).status,
    ).toBe(404);

    expect(await WorkSessionCorrection.count()).toBe(0);
    expect((await WorkSession.findByPk(sent.id)).cantidad).toBe('2.50');
  });

  it('anula sin borrar, registra quién y cuándo y excluye la sesión de los totales', async () => {
    const session = await createSession({ item: itemA, cantidad: '5.00' });
    const file = await attachFile(session);

    const response = await adminAgent.post(
      `/api/cases/${caseA.id}/sessions/${session.id}/void`,
    );
    expect(response.status).toBe(200);
    expect(response.body.session).toMatchObject({
      id: session.id,
      estado: 'enviada',
      anulada: true,
      anulada_por: { id: admin.id, username: 'admin' },
      archivos: [{ id: file.id }],
    });
    expect(response.body.session.anulada_at).toEqual(expect.any(String));
    const stored = await WorkSession.findByPk(session.id);
    expect(stored.voided_by).toBe(admin.id);
    expect(stored.voided_at).toBeInstanceOf(Date);
    expect(await WorkSession.count({ where: { id: session.id } })).toBe(1);

    const list = await managerAgent.get(`/api/cases/${caseA.id}/sessions`);
    expect(list.body.totals).toEqual([]);
    expect(list.body.sessions).toHaveLength(1);

    const repeated = await managerAgent.post(
      `/api/cases/${caseA.id}/sessions/${session.id}/void`,
    );
    expect(repeated.status).toBe(409);
    const unchanged = await WorkSession.findByPk(session.id);
    expect(unchanged.voided_by).toBe(admin.id);
    expect(unchanged.voided_at.getTime()).toBe(stored.voided_at.getTime());

    const draft = await createSession({ estado: 'borrador' });
    expect(
      (
        await managerAgent.post(
          `/api/cases/${caseA.id}/sessions/${draft.id}/void`,
        )
      ).status,
    ).toBe(404);
    const otherCaseSession = await createSession({ caseRecord: caseB });
    expect(
      (
        await managerAgent.post(
          `/api/cases/${caseA.id}/sessions/${otherCaseSession.id}/void`,
        )
      ).status,
    ).toBe(404);
  });

  it('sirve archivos locales con autorización, rangos y sin exponer claves', async () => {
    const session = await createSession();
    const file = await attachFile(session);
    const url = `/api/cases/${caseA.id}/sessions/${session.id}/files/${file.id}/content`;

    const full = await binaryRequest(managerAgent.get(url));
    expect(full.status).toBe(200);
    expect(full.headers['content-type']).toBe('image/jpeg');
    expect(full.headers['cache-control']).toBe('private, no-store');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(full.body, JPEG)).toBe(0);

    const partial = await binaryRequest(managerAgent.get(url).set('Range', 'bytes=0-3'));
    expect(partial.status).toBe(206);
    expect(partial.headers['content-range']).toBe(`bytes 0-3/${JPEG.length}`);
    expect(partial.headers['content-length']).toBe('4');
    expect(Buffer.compare(partial.body, JPEG.subarray(0, 4))).toBe(0);

    const suffix = await binaryRequest(managerAgent.get(url).set('Range', 'bytes=-4'));
    expect(suffix.status).toBe(206);
    expect(Buffer.compare(suffix.body, JPEG.subarray(-4))).toBe(0);

    const invalid = await managerAgent.get(url).set('Range', 'bytes=9999-');
    expect(invalid.status).toBe(416);
    expect(invalid.headers['content-range']).toBe(`bytes */${JPEG.length}`);

    const draft = await createSession({ estado: 'borrador' });
    const draftFile = await attachFile(draft);
    const draftUrl = `/api/cases/${caseA.id}/sessions/${draft.id}/files/${draftFile.id}/content`;
    expect((await managerAgent.get(draftUrl)).status).toBe(404);

    const otherSession = await createSession();
    const wrongSessionUrl = `/api/cases/${caseA.id}/sessions/${otherSession.id}/files/${file.id}/content`;
    expect((await managerAgent.get(wrongSessionUrl)).status).toBe(404);
    const otherCaseUrl = `/api/cases/${caseB.id}/sessions/${session.id}/files/${file.id}/content`;
    expect((await managerAgent.get(otherCaseUrl)).status).toBe(404);

    await Case.update({ deleted_at: new Date() }, { where: { id: caseA.id } });
    expect((await managerAgent.get(url)).status).toBe(404);
  });

  it('redirige a una URL firmada de R2 solo después de autorizar un archivo enviado', async () => {
    const session = await createSession();
    const file = await attachFile(session);
    const draft = await createSession({ estado: 'borrador' });
    const draftFile = await attachFile(draft);
    const signedUrl = 'https://r2.example/sessions/objeto?X-Amz-Signature=secreta';
    const calls = [];
    const provider = vi.fn(() => ({
      driver: 'r2',
      async signedReadUrl(key, expiresInSeconds) {
        calls.push({ key, expiresInSeconds });
        return signedUrl;
      },
    }));
    const r2App = createApp({ storageProvider: provider });
    const r2ManagerAgent = (await loginUser(r2App, 'gerente')).agent;
    const r2WorkerAgent = (await loginWorker(r2App, 'Trabajador Uno', '1234')).agent;
    const url = `/api/cases/${caseA.id}/sessions/${session.id}/files/${file.id}/content`;

    const anonymous = await request(r2App).get(url);
    expect(anonymous.status).toBe(401);
    expect(provider).not.toHaveBeenCalled();
    const forbidden = await r2WorkerAgent.get(url);
    expect(forbidden.status).toBe(403);
    expect(provider).not.toHaveBeenCalled();

    const draftUrl = `/api/cases/${caseA.id}/sessions/${draft.id}/files/${draftFile.id}/content`;
    expect((await r2ManagerAgent.get(draftUrl)).status).toBe(404);
    expect(provider).not.toHaveBeenCalled();

    const redirected = await r2ManagerAgent.get(url);
    expect(redirected.status).toBe(302);
    expect(redirected.headers.location).toBe(signedUrl);
    expect(redirected.headers['cache-control']).toBe('private, no-store');
    expect(redirected.text).toBe('');
    expect(JSON.stringify(redirected.headers)).not.toContain('storage_key');
    expect(calls).toEqual([{ key: file.storage_key, expiresInSeconds: 300 }]);
  });

  it('oculta URLs firmadas si el almacenamiento R2 falla al firmar', async () => {
    const session = await createSession();
    const file = await attachFile(session);
    const secretUrl = 'https://r2.example/objeto?X-Amz-Signature=no-debe-salir';
    const r2App = createApp({
      storageProvider: () => ({
        driver: 'r2',
        async signedReadUrl() {
          throw new Error(`Fallo al firmar ${secretUrl}`);
        },
      }),
    });
    const r2ManagerAgent = (await loginUser(r2App, 'gerente')).agent;

    const response = await r2ManagerAgent.get(
      `/api/cases/${caseA.id}/sessions/${session.id}/files/${file.id}/content`,
    );
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: { code: 'STORAGE_UNAVAILABLE', message: 'No fue posible acceder al archivo.' },
    });
    expect(JSON.stringify(response.body)).not.toContain('firma');
    expect(JSON.stringify(response.headers)).not.toContain('X-Amz-Signature');
  });
});
