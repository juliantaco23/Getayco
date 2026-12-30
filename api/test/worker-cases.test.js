import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker, loginUser, loginWorker } from './helpers/auth.js';
import { clearBusinessTables, createCatalogItem } from './helpers/business.js';

const { Case, CaseActivity, CaseWorker } = models;

const FORBIDDEN_VALUES = ['987654.320', '123456.780'];
const PRICE_KEY_PATTERN = /precio|price/iu;

function assertNoPriceData(payload) {
  const text = JSON.stringify(payload);
  expect(text.toLowerCase()).not.toContain('precio');
  expect(text.toLowerCase()).not.toContain('price');
  for (const value of FORBIDDEN_VALUES) {
    expect(text).not.toContain(value);
  }

  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        expect(key).not.toMatch(PRICE_KEY_PATTERN);
        visit(child);
      }
    }
  };
  visit(payload);
}

describe('casos para el trabajador', () => {
  let app;
  let gerenteUser;
  let workerA;
  let workerB;
  let itemOne;
  let itemTwo;
  let openA;
  let openB;
  let closedA;
  let cancelledA;
  let deletedA;

  async function createCaseRecord({
    codigo,
    nombre,
    estado = 'abierto',
    deleted_at = null,
    activities = [],
    workers = [],
    fechas = {},
  }) {
    const record = await Case.create({
      contract_id: 1,
      codigo,
      nombre,
      lugar: 'Obra Norte',
      estado,
      deleted_at,
      created_by: gerenteUser.id,
      ...fechas,
    });
    if (activities.length > 0) {
      await CaseActivity.bulkCreate(
        activities.map((catalogItemId) => ({
          case_id: record.id,
          catalog_item_id: catalogItemId,
        })),
      );
    }
    if (workers.length > 0) {
      await CaseWorker.bulkCreate(
        workers.map((workerId) => ({ case_id: record.id, worker_id: workerId })),
      );
    }
    return record;
  }

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await clearBusinessTables();
    app = createApp();
    gerenteUser = await createUser({ username: 'gerente', rol: 'gerente' });
    workerA = await createWorker({ nombre: 'Ana' });
    workerB = await createWorker({ nombre: 'Beto' });
    itemOne = await createCatalogItem({
      descripcion: 'ACTIVIDAD UNO',
      unidad: 'UN',
      precio: '987654.320',
    });
    itemTwo = await createCatalogItem({
      descripcion: 'ACTIVIDAD DOS',
      unidad: 'M²',
      precio: '123456.780',
    });

    openA = await createCaseRecord({
      codigo: 'ABIERTO-A',
      nombre: 'Caso abierto A',
      activities: [itemOne.id, itemTwo.id],
      workers: [workerA.id, workerB.id],
      fechas: { fecha_solicitud: '2026-12-01', fecha_limite: '2026-12-11' },
    });
    openB = await createCaseRecord({
      codigo: 'ABIERTO-B',
      nombre: 'Caso abierto B',
      activities: [itemOne.id],
      workers: [workerB.id],
    });
    closedA = await createCaseRecord({
      codigo: 'CERRADO-A',
      nombre: 'Caso cerrado A',
      estado: 'cerrado',
      activities: [itemOne.id],
      workers: [workerA.id],
    });
    cancelledA = await createCaseRecord({
      codigo: 'CANCELADO-A',
      nombre: 'Caso cancelado A',
      estado: 'cancelado',
      activities: [itemOne.id],
      workers: [workerA.id],
    });
    deletedA = await createCaseRecord({
      codigo: 'ELIMINADO-A',
      nombre: 'Caso eliminado A',
      deleted_at: new Date(),
      activities: [itemOne.id],
      workers: [workerA.id],
    });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('exige autenticación', async () => {
    expect((await request(app).get('/api/cases')).status).toBe(401);
    expect((await request(app).get(`/api/cases/${openA.id}`)).status).toBe(401);
    expect((await request(app).post('/api/cases').send({})).status).toBe(401);
  });

  it('lista solo los casos abiertos asignados al trabajador con lista blanca sin precios', async () => {
    const worker = await loginWorker(app, 'Ana');

    const list = await worker.agent.get('/api/cases');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.limit).toBe(20);
    expect(list.body.offset).toBe(0);
    expect(list.body.cases).toEqual([
      {
        id: openA.id,
        codigo: 'ABIERTO-A',
        nombre: 'Caso abierto A',
        lugar: 'Obra Norte',
        fecha_solicitud: '2026-12-01',
        fecha_limite: '2026-12-11',
        fecha_cierre: null,
        fecha_cierre_gestora: null,
        actividades: [
          { id: itemOne.id, descripcion: 'ACTIVIDAD UNO', unidad: 'UN' },
          { id: itemTwo.id, descripcion: 'ACTIVIDAD DOS', unidad: 'M²' },
        ],
      },
    ]);
    assertNoPriceData(list.body);

    const withSearch = await worker.agent.get('/api/cases').query({ q: 'ABIERTO' });
    expect(withSearch.body.total).toBe(1);
    expect(withSearch.body.cases.map((item) => item.id)).toEqual([openA.id]);

    const closedFilter = await worker.agent.get('/api/cases').query({ estado: 'cerrado' });
    expect(closedFilter.status).toBe(200);
    expect(closedFilter.body.cases).toEqual([]);

    const detail = await worker.agent.get(`/api/cases/${openA.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toEqual({ case: list.body.cases[0] });
    assertNoPriceData(detail.body);

    const workerBLogin = await loginWorker(app, 'Beto');
    const listB = await workerBLogin.agent.get('/api/cases');
    expect(listB.status).toBe(200);
    expect(listB.body.total).toBe(2);
    expect(listB.body.cases.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [openA.id, openB.id].sort((a, b) => a - b),
    );
    assertNoPriceData(listB.body);
    expect((await workerBLogin.agent.get(`/api/cases/${openA.id}`)).status).toBe(200);
  });

  it('responde 404 para casos ajenos, cerrados, cancelados o eliminados', async () => {
    const worker = await loginWorker(app, 'Ana');

    for (const caseId of [
      openB.id,
      closedA.id,
      cancelledA.id,
      deletedA.id,
      999999,
    ]) {
      const response = await worker.agent.get(`/api/cases/${caseId}`);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('devuelve 403 al trabajador en mutaciones, catálogo, contratos y oficinas', async () => {
    const worker = await loginWorker(app, 'Ana');

    const create = await worker.agent.post('/api/cases').send({
      contract_id: 1,
      nombre: 'No permitido',
      lugar: 'Obra',
      actividades: [itemOne.id],
      trabajadores: [workerA.id],
    });
    expect(create.status).toBe(403);
    expect(
      (await worker.agent.patch(`/api/cases/${openA.id}`).send({ nombre: 'No' })).status,
    ).toBe(403);
    expect((await worker.agent.delete(`/api/cases/${openA.id}`)).status).toBe(403);

    expect((await worker.agent.get('/api/contracts')).status).toBe(403);
    expect((await worker.agent.get('/api/catalog-items')).status).toBe(403);
    expect(
      (await worker.agent.get('/api/catalog-items/search').query({ contract_id: '1', q: 'A' }))
        .status,
    ).toBe(403);
    expect(
      (
        await worker.agent.post('/api/catalog-items').send({
          contract_id: 1,
          codigo: 'A-001',
          categoria: 'General',
          descripcion: 'No permitido',
          unidad: 'UN',
          precio: '1.00',
        })
      ).status,
    ).toBe(403);
    expect(
      (await worker.agent.patch(`/api/catalog-items/${itemOne.id}`).send({ activo: false }))
        .status,
    ).toBe(403);
    expect((await worker.agent.get('/api/offices')).status).toBe(403);
  });

  it('permite a gerencia ver todos los casos no eliminados con precios', async () => {
    const gerente = await loginUser(app, 'gerente');
    const list = await gerente.agent.get('/api/cases');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(4);
    expect(list.body.cases.map((item) => item.id)).toEqual([
      cancelledA.id,
      closedA.id,
      openB.id,
      openA.id,
    ]);

    const closed = await gerente.agent.get(`/api/cases/${closedA.id}`);
    expect(closed.status).toBe(200);
    expect(closed.body.case.actividades[0].precio).toBe('987654.320');
    expect((await gerente.agent.get(`/api/cases/${deletedA.id}`)).status).toBe(404);
  });
});
