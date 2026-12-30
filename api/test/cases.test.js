import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { createCase } from '../src/modules/cases/case.service.js';
import { migrateFresh } from './helpers/database.js';
import {
  createUser,
  createWorker,
  loginUser,
  loginWorker,
} from './helpers/auth.js';
import {
  clearBusinessTables,
  createCatalogItem,
  createOffice,
} from './helpers/business.js';

const { Case, CaseActivity, CaseWorker } = models;

const MENORES_CONTRACT = {
  id: 1,
  clave: 'obras_civiles_menores',
  nombre: 'Obras civiles menores',
  grupo_busqueda: 'menores',
};
const MAYORES_CONTRACT = {
  id: 2,
  clave: 'obras_civiles_mayores',
  nombre: 'Obras civiles mayores',
  grupo_busqueda: 'obras_civiles_mayores',
};
const ELECTRICAS_CONTRACT = {
  id: 3,
  clave: 'obras_electricas_menores',
  nombre: 'Obras eléctricas menores',
  grupo_busqueda: 'menores',
};

describe('gestión de casos', () => {
  let app;
  let gerenteUser;
  let worker;
  let inactiveWorker;
  let activeItem;
  let secondItem;
  let inactiveItem;
  let otherGroupItem;
  let office;

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await clearBusinessTables();
    app = createApp();
    gerenteUser = await createUser({ username: 'gerente', rol: 'gerente' });
    await createUser({ username: 'admin', rol: 'admin' });
    worker = await createWorker({ nombre: 'Ana' });
    inactiveWorker = await createWorker({ nombre: 'Luis', activo: false });
    activeItem = await createCatalogItem({
      contract_id: 1,
      codigo: 'A-001',
      descripcion: 'ACTIVIDAD ACTIVA',
      precio: '1234.560',
    });
    secondItem = await createCatalogItem({
      contract_id: 3,
      codigo: 'E-001',
      descripcion: 'ACTIVIDAD DOS',
      precio: '98765.430',
    });
    inactiveItem = await createCatalogItem({
      contract_id: 1,
      codigo: 'A-002',
      descripcion: 'ACTIVIDAD INACTIVA',
      precio: '555.550',
      activo: false,
    });
    otherGroupItem = await createCatalogItem({
      contract_id: 2,
      codigo: 'M-001',
      descripcion: 'ACTIVIDAD MAYORES',
      precio: '444.440',
    });
    office = await createOffice();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  function minimalCaseBody(overrides = {}) {
    return {
      contract_id: 1,
      nombre: 'Caso mínimo',
      lugar: 'Obra Norte',
      actividades: [activeItem.id],
      trabajadores: [worker.id],
      ...overrides,
    };
  }

  it('exige autenticación y reserva las mutaciones para admin y gerente', async () => {
    const anonymousList = await request(app).get('/api/cases');
    expect(anonymousList.status).toBe(401);
    const anonymousCreate = await request(app).post('/api/cases').send(minimalCaseBody());
    expect(anonymousCreate.status).toBe(401);

    const workerLogin = await loginWorker(app, 'Ana');
    expect((await workerLogin.agent.post('/api/cases').send(minimalCaseBody())).status).toBe(403);
    expect((await workerLogin.agent.patch('/api/cases/1').send({ nombre: 'x' })).status).toBe(403);
    expect((await workerLogin.agent.delete('/api/cases/1')).status).toBe(403);
    expect((await workerLogin.agent.get('/api/cases')).status).toBe(200);

    const gerente = await loginUser(app, 'gerente');
    const admin = await loginUser(app, 'admin');
    const createdByGerente = await gerente.agent.post('/api/cases').send(minimalCaseBody());
    expect(createdByGerente.status).toBe(201);
    const createdByAdmin = await admin.agent.post('/api/cases').send(minimalCaseBody());
    expect(createdByAdmin.status).toBe(201);
  });

  it('crea un caso mínimo con contrato, código generado y relaciones persistidas', async () => {
    const gerente = await loginUser(app, 'gerente');

    const response = await gerente.agent.post('/api/cases').send(minimalCaseBody());
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      case: {
        id: expect.any(Number),
        contract_id: 1,
        contrato: MENORES_CONTRACT,
        codigo: expect.stringMatching(/^CASO-\d{4}-\d{6}$/u),
        nombre: 'Caso mínimo',
        lugar: 'Obra Norte',
        office_id: null,
        oficina: null,
        ref_externa: null,
        fecha_solicitud: null,
        fecha_limite: null,
        fecha_cierre: null,
        fecha_cierre_gestora: null,
        estado: 'abierto',
        created_by: gerenteUser.id,
        actividades: [
          {
            id: activeItem.id,
            contract_id: 1,
            codigo: 'A-001',
            categoria: 'General',
            descripcion: 'ACTIVIDAD ACTIVA',
            unidad: 'UN',
            precio: '1234.560',
            activo: true,
            contrato: MENORES_CONTRACT,
          },
        ],
        trabajadores: [{ id: worker.id, nombre: 'Ana', activo: true }],
      },
    });

    expect(await Case.count()).toBe(1);
    expect(await CaseActivity.count({ where: { case_id: response.body.case.id } })).toBe(1);
    expect(await CaseWorker.count({ where: { case_id: response.body.case.id } })).toBe(1);
  });

  it('permite actividades de contratos del mismo grupo y rechaza las de otro grupo', async () => {
    const gerente = await loginUser(app, 'gerente');

    const full = await gerente.agent.post('/api/cases').send({
      contract_id: 1,
      nombre: 'Caso completo',
      codigo: ' OBRA-001 ',
      lugar: 'Sede principal',
      office_id: office.id,
      ref_externa: ' INM-42 ',
      fecha_solicitud: '2026-12-01',
      fecha_cierre: '2026-12-20',
      fecha_cierre_gestora: '2026-12-22',
      estado: 'cerrado',
      actividades: [activeItem.id, secondItem.id],
      trabajadores: [worker.id],
    });
    expect(full.status).toBe(201);
    expect(full.body.case).toMatchObject({
      contract_id: 1,
      contrato: MENORES_CONTRACT,
      codigo: 'OBRA-001',
      nombre: 'Caso completo',
      lugar: 'Sede principal',
      office_id: office.id,
      oficina: {
        id: office.id,
        codigo: '001',
        nombre: 'Oficina Centro',
        ciudad: 'Ciudad Ejemplo',
      },
      ref_externa: 'INM-42',
      fecha_solicitud: '2026-12-01',
      fecha_limite: '2026-12-11',
      fecha_cierre: '2026-12-20',
      fecha_cierre_gestora: '2026-12-22',
      estado: 'cerrado',
      created_by: gerenteUser.id,
    });
    expect(full.body.case.actividades.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [activeItem.id, secondItem.id].sort((a, b) => a - b),
    );
    expect(full.body.case.actividades.map((item) => item.precio)).toContain('98765.430');
    expect(full.body.case.actividades.map((item) => item.contrato.clave)).toContain(
      ELECTRICAS_CONTRACT.clave,
    );

    const otherGroupCase = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        contract_id: 2,
        codigo: 'MAY-001',
        actividades: [otherGroupItem.id],
      }),
    );
    expect(otherGroupCase.status).toBe(201);
    expect(otherGroupCase.body.case.contrato).toEqual(MAYORES_CONTRACT);

    const explicitDeadline = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'OBRA-002',
        fecha_solicitud: '2026-12-01',
        fecha_limite: '2026-12-05',
      }),
    );
    expect(explicitDeadline.status).toBe(201);
    expect(explicitDeadline.body.case.fecha_limite).toBe('2026-12-05');

    const rollover = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'OBRA-003',
        fecha_solicitud: '2026-12-25',
      }),
    );
    expect(rollover.status).toBe(201);
    expect(rollover.body.case.fecha_limite).toBe('2027-01-04');

    const duplicate = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({ codigo: 'OBRA-001' }),
    );
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    const duplicateIgnoringCase = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({ codigo: 'obra-001' }),
    );
    expect(duplicateIgnoringCase.status).toBe(409);
    expect(await Case.count()).toBe(4);
  });

  it('valida campos obligatorios, contrato, fechas, estado, relaciones y existencia de inactivos', async () => {
    const gerente = await loginUser(app, 'gerente');
    const invalidPayloads = [
      {},
      withoutField('contract_id'),
      minimalCaseBody({ contract_id: 999999 }),
      minimalCaseBody({ contract_id: '1' }),
      minimalCaseBody({ nombre: '   ' }),
      minimalCaseBody({ lugar: '' }),
      minimalCaseBody({ codigo: '   ' }),
      withoutField('actividades'),
      withoutField('trabajadores'),
      minimalCaseBody({ actividades: [] }),
      minimalCaseBody({ trabajadores: [] }),
      minimalCaseBody({ actividades: [activeItem.id, activeItem.id] }),
      minimalCaseBody({ trabajadores: [worker.id, worker.id] }),
      minimalCaseBody({ actividades: [inactiveItem.id] }),
      minimalCaseBody({ trabajadores: [inactiveWorker.id] }),
      minimalCaseBody({ actividades: [999999] }),
      minimalCaseBody({ trabajadores: [999999] }),
      minimalCaseBody({ actividades: ['1'] }),
      minimalCaseBody({ office_id: 999999 }),
      minimalCaseBody({ fecha_solicitud: '2026-02-30' }),
      minimalCaseBody({ fecha_limite: '2026-13-01' }),
      minimalCaseBody({ fecha_cierre: '01/12/2026' }),
      minimalCaseBody({ estado: 'en_proceso' }),
      minimalCaseBody({ extra: true }),
    ];

    for (const payload of invalidPayloads) {
      const response = await gerente.agent.post('/api/cases').send(payload);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    const inactiveActivity = await gerente.agent
      .post('/api/cases')
      .send(minimalCaseBody({ actividades: [inactiveItem.id] }));
    expect(inactiveActivity.body.error.fields.actividades).toBeDefined();

    const otherGroupActivity = await gerente.agent
      .post('/api/cases')
      .send(minimalCaseBody({ actividades: [otherGroupItem.id] }));
    expect(otherGroupActivity.status).toBe(400);
    expect(otherGroupActivity.body.error.fields.actividades).toBeDefined();

    const inactiveWorkerResponse = await gerente.agent
      .post('/api/cases')
      .send(minimalCaseBody({ trabajadores: [inactiveWorker.id] }));
    expect(inactiveWorkerResponse.body.error.fields.trabajadores).toBeDefined();

    const missingOffice = await gerente.agent
      .post('/api/cases')
      .send(minimalCaseBody({ office_id: 999999 }));
    expect(missingOffice.body.error.fields.office_id).toBeDefined();

    expect(await Case.count()).toBe(0);
  });

  it('reintenta cuando el código generado colisiona con uno existente', async () => {
    const existing = await Case.create({
      contract_id: 1,
      codigo: 'CASO-2026-111111',
      nombre: 'Existente',
      lugar: 'Obra',
      created_by: gerenteUser.id,
    });

    const codes = [existing.codigo, 'CASO-2026-222222'];
    let calls = 0;
    const created = await createCase({
      actorId: gerenteUser.id,
      input: {
        contract_id: 1,
        nombre: 'Caso con reintento',
        lugar: 'Obra Sur',
        actividades: [activeItem.id],
        trabajadores: [worker.id],
      },
      generateCode: () => {
        const code = codes[calls];
        calls += 1;
        return code;
      },
    });

    expect(calls).toBe(2);
    expect(created.codigo).toBe('CASO-2026-222222');
    expect(await Case.count()).toBe(2);
  });

  it('edita el caso conservando asignados inactivos, valida contrato y rechaza inactivos nuevos', async () => {
    const gerente = await loginUser(app, 'gerente');
    const created = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'EDIT-001',
        office_id: office.id,
        ref_externa: 'REF-1',
        fecha_solicitud: '2026-12-01',
      }),
    );
    expect(created.status).toBe(201);
    const caseId = created.body.case.id;

    await activeItem.update({ activo: false });
    await worker.update({ activo: false });
    const newWorker = await createWorker({ nombre: 'Pedro' });
    const newInactiveItem = await createCatalogItem({
      descripcion: 'ACTIVIDAD INACTIVA NUEVA',
      activo: false,
    });
    const newInactiveWorker = await createWorker({ nombre: 'Marta', activo: false });

    const keepInactive = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({
        nombre: 'Caso editado',
        actividades: [activeItem.id, secondItem.id],
        trabajadores: [worker.id, newWorker.id],
      });
    expect(keepInactive.status).toBe(200);
    expect(keepInactive.body.case.nombre).toBe('Caso editado');
    expect(
      keepInactive.body.case.actividades.map((item) => item.id).sort((a, b) => a - b),
    ).toEqual([activeItem.id, secondItem.id].sort((a, b) => a - b));
    expect(
      keepInactive.body.case.trabajadores.map((item) => item.id).sort((a, b) => a - b),
    ).toEqual([worker.id, newWorker.id].sort((a, b) => a - b));
    expect(await CaseActivity.count({ where: { case_id: caseId } })).toBe(2);
    expect(await CaseWorker.count({ where: { case_id: caseId } })).toBe(2);

    const rejectInactiveActivity = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ actividades: [activeItem.id, newInactiveItem.id] });
    expect(rejectInactiveActivity.status).toBe(400);
    expect(rejectInactiveActivity.body.error.fields.actividades).toBeDefined();

    const rejectInactiveWorker = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ trabajadores: [worker.id, newInactiveWorker.id] });
    expect(rejectInactiveWorker.status).toBe(400);
    expect(rejectInactiveWorker.body.error.fields.trabajadores).toBeDefined();
    expect(await CaseActivity.count({ where: { case_id: caseId } })).toBe(2);
    expect(await CaseWorker.count({ where: { case_id: caseId } })).toBe(2);

    const onlyName = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ nombre: 'Solo nombre' });
    expect(onlyName.status).toBe(200);
    expect(onlyName.body.case.actividades).toHaveLength(2);
    expect(onlyName.body.case.trabajadores).toHaveLength(2);

    const replaced = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({
        actividades: [secondItem.id],
        trabajadores: [newWorker.id],
        office_id: null,
        ref_externa: '   ',
        fecha_limite: '2026-12-20',
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body.case.actividades.map((item) => item.id)).toEqual([secondItem.id]);
    expect(replaced.body.case.trabajadores.map((item) => item.id)).toEqual([newWorker.id]);
    expect(replaced.body.case.office_id).toBeNull();
    expect(replaced.body.case.oficina).toBeNull();
    expect(replaced.body.case.ref_externa).toBeNull();
    expect(replaced.body.case.fecha_limite).toBe('2026-12-20');

    const incompatibleContract = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ contract_id: 2 });
    expect(incompatibleContract.status).toBe(400);
    expect(incompatibleContract.body.error.fields.actividades).toBeDefined();

    const changedContract = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ contract_id: 2, actividades: [otherGroupItem.id] });
    expect(changedContract.status).toBe(200);
    expect(changedContract.body.case.contract_id).toBe(2);
    expect(changedContract.body.case.contrato).toEqual(MAYORES_CONTRACT);
    expect(changedContract.body.case.actividades.map((item) => item.id)).toEqual([
      otherGroupItem.id,
    ]);

    const other = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'EDIT-002',
        actividades: [secondItem.id],
        trabajadores: [newWorker.id],
      }),
    );
    expect(other.status).toBe(201);
    const duplicateCode = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ codigo: 'EDIT-002' });
    expect(duplicateCode.status).toBe(409);
    expect((await Case.findByPk(caseId)).codigo).toBe('EDIT-001');

    const emptyUpdate = await gerente.agent.patch(`/api/cases/${caseId}`).send({});
    expect(emptyUpdate.status).toBe(400);

    const invalidUpdate = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ fecha_solicitud: '2026-02-30' });
    expect(invalidUpdate.status).toBe(400);

    const invalidContractUpdate = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ contract_id: 999999 });
    expect(invalidContractUpdate.status).toBe(400);

    const missingUpdate = await gerente.agent
      .patch('/api/cases/999999')
      .send({ nombre: 'No existe' });
    expect(missingUpdate.status).toBe(404);

    const badId = await gerente.agent.patch('/api/cases/abc').send({ nombre: 'No existe' });
    expect(badId.status).toBe(400);
  });

  it('lista, busca, filtra, pagina y elimina lógicamente los casos', async () => {
    const gerente = await loginUser(app, 'gerente');

    const first = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'C-001',
        nombre: 'Reparación de baño',
        ref_externa: 'INM-100',
      }),
    );
    const second = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'C-002',
        nombre: 'Pintura de fachada',
        ref_externa: 'BDB-200',
        estado: 'cerrado',
      }),
    );
    const third = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({
        codigo: 'C-003',
        nombre: 'Electricidad general',
      }),
    );
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    const firstId = first.body.case.id;
    const secondId = second.body.case.id;
    const thirdId = third.body.case.id;

    const list = await gerente.agent.get('/api/cases');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(3);
    expect(list.body.limit).toBe(20);
    expect(list.body.offset).toBe(0);
    expect(list.body.cases.map((item) => item.id)).toEqual([thirdId, secondId, firstId]);

    const byName = await gerente.agent.get('/api/cases').query({ q: 'reparacion' });
    expect(byName.body.cases.map((item) => item.id)).toEqual([firstId]);

    const byReference = await gerente.agent.get('/api/cases').query({ q: 'bdb-200' });
    expect(byReference.body.cases.map((item) => item.id)).toEqual([secondId]);

    const byCode = await gerente.agent.get('/api/cases').query({ q: 'c-003' });
    expect(byCode.body.cases.map((item) => item.id)).toEqual([thirdId]);

    const escapedWildcard = await gerente.agent.get('/api/cases').query({ q: 'C_0' });
    expect(escapedWildcard.status).toBe(200);
    expect(escapedWildcard.body.cases).toEqual([]);

    const closed = await gerente.agent.get('/api/cases').query({ estado: 'cerrado' });
    expect(closed.body.total).toBe(1);
    expect(closed.body.cases.map((item) => item.id)).toEqual([secondId]);

    const invalidEstado = await gerente.agent.get('/api/cases').query({ estado: 'otro' });
    expect(invalidEstado.status).toBe(400);
    const invalidLimit = await gerente.agent.get('/api/cases').query({ limit: '0' });
    expect(invalidLimit.status).toBe(400);
    const invalidOffset = await gerente.agent.get('/api/cases').query({ offset: '-1' });
    expect(invalidOffset.status).toBe(400);

    const pageOne = await gerente.agent.get('/api/cases').query({ limit: '2', offset: '0' });
    expect(pageOne.body.total).toBe(3);
    expect(pageOne.body.cases.map((item) => item.id)).toEqual([thirdId, secondId]);
    const pageTwo = await gerente.agent.get('/api/cases').query({ limit: '2', offset: '2' });
    expect(pageTwo.body.total).toBe(3);
    expect(pageTwo.body.cases.map((item) => item.id)).toEqual([firstId]);

    const detail = await gerente.agent.get(`/api/cases/${secondId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.case.id).toBe(secondId);
    expect(detail.body.case.actividades[0].precio).toBe('1234.560');
    const missingDetail = await gerente.agent.get('/api/cases/999999');
    expect(missingDetail.status).toBe(404);

    const deleted = await gerente.agent.delete(`/api/cases/${secondId}`);
    expect(deleted.status).toBe(204);
    const stored = await Case.findByPk(secondId);
    expect(stored).not.toBeNull();
    expect(stored.deleted_at).toBeInstanceOf(Date);
    expect(stored.codigo).toBe('C-002');
    expect(await CaseActivity.count({ where: { case_id: secondId } })).toBe(1);

    const afterDelete = await gerente.agent.get('/api/cases');
    expect(afterDelete.body.total).toBe(2);
    expect(afterDelete.body.cases.map((item) => item.id)).toEqual([thirdId, firstId]);
    expect((await gerente.agent.get(`/api/cases/${secondId}`)).status).toBe(404);
    expect(
      (await gerente.agent.patch(`/api/cases/${secondId}`).send({ nombre: 'x' })).status,
    ).toBe(404);
    expect((await gerente.agent.delete(`/api/cases/${secondId}`)).status).toBe(404);
    expect((await gerente.agent.delete('/api/cases/999999')).status).toBe(404);
    expect((await gerente.agent.delete('/api/cases/abc')).status).toBe(400);
  });

  it('revierte la transacción si falla el reemplazo de relaciones', async () => {
    const gerente = await loginUser(app, 'gerente');
    const spyCreate = vi
      .spyOn(CaseWorker, 'bulkCreate')
      .mockRejectedValueOnce(new Error('fallo simulado'));
    const failedCreate = await gerente.agent.post('/api/cases').send(minimalCaseBody());
    spyCreate.mockRestore();

    expect(failedCreate.status).toBe(500);
    expect(failedCreate.body.error.code).toBe('INTERNAL_ERROR');
    expect(await Case.count()).toBe(0);
    expect(await CaseActivity.count()).toBe(0);
    expect(await CaseWorker.count()).toBe(0);

    const created = await gerente.agent.post('/api/cases').send(
      minimalCaseBody({ codigo: 'TX-001', nombre: 'Original' }),
    );
    expect(created.status).toBe(201);
    const caseId = created.body.case.id;
    const newWorker = await createWorker({ nombre: 'Pedro' });

    const spyUpdate = vi
      .spyOn(CaseWorker, 'bulkCreate')
      .mockRejectedValueOnce(new Error('fallo simulado'));
    const failedUpdate = await gerente.agent
      .patch(`/api/cases/${caseId}`)
      .send({ nombre: 'Cambiado', trabajadores: [newWorker.id] });
    spyUpdate.mockRestore();

    expect(failedUpdate.status).toBe(500);
    const stored = await Case.findByPk(caseId);
    expect(stored.nombre).toBe('Original');
    expect(await CaseWorker.count({ where: { case_id: caseId, worker_id: worker.id } })).toBe(1);
    expect(await CaseWorker.count({ where: { case_id: caseId, worker_id: newWorker.id } })).toBe(0);
  });
});

function withoutField(field) {
  const body = {
    contract_id: 1,
    nombre: 'Caso sin campo',
    lugar: 'Obra',
    actividades: [1],
    trabajadores: [1],
  };
  delete body[field];
  return body;
}
