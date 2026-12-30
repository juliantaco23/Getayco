import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker, loginUser, loginWorker } from './helpers/auth.js';
import { clearBusinessTables, createCatalogItem } from './helpers/business.js';

describe('catálogo de actividades y contratos', () => {
  let app;

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await clearBusinessTables();
    app = createApp();
    await createUser({ username: 'gerente', rol: 'gerente' });
    await createUser({ username: 'admin', rol: 'admin' });
    await createWorker({ nombre: 'Ana' });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('lista los cinco contratos y reserva catálogo y contratos para admin y gerente', async () => {
    const item = await createCatalogItem();
    const anonymousContracts = await request(app).get('/api/contracts');
    expect(anonymousContracts.status).toBe(401);
    const anonymousCatalog = await request(app).get('/api/catalog-items');
    expect(anonymousCatalog.status).toBe(401);

    const worker = await loginWorker(app, 'Ana');
    expect((await worker.agent.get('/api/contracts')).status).toBe(403);
    expect((await worker.agent.get('/api/catalog-items')).status).toBe(403);
    expect((await worker.agent.get('/api/catalog-items/search')).status).toBe(403);
    expect(
      (
        await worker.agent.post('/api/catalog-items').send({
          contract_id: 1,
          codigo: 'A-001',
          categoria: 'General',
          descripcion: 'Nueva actividad',
          unidad: 'UN',
          precio: '100.00',
        })
      ).status,
    ).toBe(403);
    expect(
      (await worker.agent.patch(`/api/catalog-items/${item.id}`).send({ activo: false })).status,
    ).toBe(403);

    const gerente = await loginUser(app, 'gerente');
    const contracts = await gerente.agent.get('/api/contracts');
    expect(contracts.status).toBe(200);
    expect(contracts.body.contracts).toEqual([
      {
        id: 1,
        clave: 'obras_civiles_menores',
        nombre: 'Obras civiles menores',
        grupo_busqueda: 'menores',
      },
      {
        id: 2,
        clave: 'obras_civiles_mayores',
        nombre: 'Obras civiles mayores',
        grupo_busqueda: 'obras_civiles_mayores',
      },
      {
        id: 3,
        clave: 'obras_electricas_menores',
        nombre: 'Obras eléctricas menores',
        grupo_busqueda: 'menores',
      },
      {
        id: 4,
        clave: 'cajeros',
        nombre: 'Cajeros',
        grupo_busqueda: 'cajeros',
      },
      {
        id: 5,
        clave: 'levantamiento',
        nombre: 'Levantamiento',
        grupo_busqueda: 'levantamiento',
      },
    ]);
    expect((await gerente.agent.get('/api/catalog-items')).status).toBe(200);
    const admin = await loginUser(app, 'admin');
    expect((await admin.agent.get('/api/catalog-items')).status).toBe(200);
  });

  it('busca dentro del grupo del contrato por código desde 1 o descripción desde 4', async () => {
    const first = await createCatalogItem({
      contract_id: 1,
      codigo: '1.01',
      categoria: 'Categoría Alfa',
      descripcion: 'ACTIVIDAD FICTICIA ALFA',
      unidad: 'M²',
      precio: '111.110',
    });
    const sharedGroup = await createCatalogItem({
      contract_id: 3,
      codigo: '2.05',
      categoria: 'Categoría Beta',
      descripcion: 'ACTIVIDAD FICTICIA BETA',
      unidad: 'UN',
      precio: '222.220',
    });
    await createCatalogItem({
      contract_id: 1,
      codigo: '1.02',
      descripcion: 'ACTIVIDAD FICTICIA INACTIVA',
      activo: false,
    });
    await createCatalogItem({
      contract_id: 2,
      codigo: '1.03',
      categoria: 'Categoría Gamma',
      descripcion: 'ACTIVIDAD FICTICIA GAMMA',
      precio: '333.330',
    });

    const gerente = await loginUser(app, 'gerente');

    const byCode = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1', q: '1' });
    expect(byCode.status).toBe(200);
    expect(byCode.body.items.map((item) => item.id)).toEqual([first.id]);
    expect(byCode.body.items[0]).toMatchObject({
      id: first.id,
      contract_id: 1,
      codigo: '1.01',
      categoria: 'Categoría Alfa',
      descripcion: 'ACTIVIDAD FICTICIA ALFA',
      unidad: 'M²',
      precio: '111.110',
      contrato: {
        id: 1,
        clave: 'obras_civiles_menores',
        nombre: 'Obras civiles menores',
        grupo_busqueda: 'menores',
      },
    });

    const byCommaCode = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1', q: '1,0' });
    expect(byCommaCode.body.items.map((item) => item.id)).toEqual([first.id]);

    const byThreeCharsDescription = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1', q: 'act' });
    expect(byThreeCharsDescription.status).toBe(200);
    expect(byThreeCharsDescription.body.items).toEqual([]);

    const byDescription = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1', q: 'actividad ficticia' });
    expect(byDescription.status).toBe(200);
    expect(byDescription.body.items.map((item) => item.id).sort((a, b) => a - b)).toEqual(
      [first.id, sharedGroup.id].sort((a, b) => a - b),
    );
    expect(byDescription.body.items.map((item) => item.contrato.clave)).toContain(
      'obras_electricas_menores',
    );

    const fromSharedContract = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '3', q: '1,01' });
    expect(fromSharedContract.body.items.map((item) => item.id)).toEqual([first.id]);

    const otherGroup = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '2', q: 'ACTIVIDAD FICTICIA' });
    expect(otherGroup.body.items).toHaveLength(1);
    expect(otherGroup.body.items[0].contrato.clave).toBe('obras_civiles_mayores');

    const invalidContract = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '999999', q: '1' });
    expect(invalidContract.status).toBe(400);
    expect(invalidContract.body.error.fields.contract_id).toBeDefined();

    const missingQuery = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1' });
    expect(missingQuery.status).toBe(400);

    const emptyQuery = await gerente.agent
      .get('/api/catalog-items/search')
      .query({ contract_id: '1', q: '   ' });
    expect(emptyQuery.status).toBe(400);
  });

  it('filtra por contrato y activo, pagina con orden determinista y devuelve precios como texto', async () => {
    const first = await createCatalogItem({
      contract_id: 1,
      codigo: 'A-1',
      descripcion: 'A actividad ficticia',
      precio: '111.110',
    });
    const second = await createCatalogItem({
      contract_id: 1,
      codigo: 'A-2',
      descripcion: 'B actividad ficticia',
      precio: '100.5',
    });
    const third = await createCatalogItem({
      contract_id: 3,
      codigo: 'C-1',
      descripcion: 'C actividad ficticia',
      precio: '333.330',
    });
    const inactive = await createCatalogItem({
      contract_id: 1,
      codigo: 'A-3',
      descripcion: 'D actividad ficticia',
      activo: false,
    });

    const gerente = await loginUser(app, 'gerente');

    const all = await gerente.agent.get('/api/catalog-items');
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(4);
    expect(all.body.limit).toBe(20);
    expect(all.body.offset).toBe(0);
    expect(all.body.items.map((item) => item.id)).toEqual([
      first.id,
      second.id,
      third.id,
      inactive.id,
    ]);
    for (const item of all.body.items) {
      expect(typeof item.precio).toBe('string');
      expect(item.precio).toMatch(/^\d+\.\d{3}$/u);
    }
    expect(all.body.items[1].precio).toBe('100.500');
    expect(all.body.items[0]).toMatchObject({
      id: first.id,
      contract_id: 1,
      codigo: 'A-1',
      categoria: 'General',
      descripcion: 'A actividad ficticia',
      unidad: 'UN',
      precio: '111.110',
      activo: true,
    });

    const byContract = await gerente.agent
      .get('/api/catalog-items')
      .query({ contract_id: '1' });
    expect(byContract.body.items.map((item) => item.id)).toEqual([
      first.id,
      second.id,
      inactive.id,
    ]);

    const active = await gerente.agent.get('/api/catalog-items').query({ activo: 'true' });
    expect(active.body.items.map((item) => item.id)).toEqual([first.id, second.id, third.id]);

    const inactiveList = await gerente.agent.get('/api/catalog-items').query({ activo: 'false' });
    expect(inactiveList.body.items.map((item) => item.id)).toEqual([inactive.id]);

    const codeSearchFromOne = await gerente.agent
      .get('/api/catalog-items')
      .query({ q: 'A-' });
    expect(codeSearchFromOne.body.items.map((item) => item.id)).toEqual([
      first.id,
      second.id,
      inactive.id,
    ]);

    const pageOne = await gerente.agent
      .get('/api/catalog-items')
      .query({ limit: '2', offset: '0' });
    expect(pageOne.body.total).toBe(4);
    expect(pageOne.body.items.map((item) => item.id)).toEqual([first.id, second.id]);

    const pageTwo = await gerente.agent
      .get('/api/catalog-items')
      .query({ limit: '2', offset: '2' });
    expect(pageTwo.body.total).toBe(4);
    expect(pageTwo.body.items.map((item) => item.id)).toEqual([third.id, inactive.id]);

    const invalidFilters = [
      { activo: 'quizas' },
      { limit: '0' },
      { limit: '101' },
      { offset: '-1' },
      { limit: 'abc' },
      { contract_id: 'abc' },
    ];
    for (const query of invalidFilters) {
      const invalid = await gerente.agent.get('/api/catalog-items').query(query);
      expect(invalid.status).toBe(400);
    }
  });

  it('crea, edita y desactiva ítems con validación, código no único y unidades canónicas', async () => {
    const gerente = await loginUser(app, 'gerente');

    const created = await gerente.agent.post('/api/catalog-items').send({
      contract_id: 1,
      codigo: ' 1,01 ',
      categoria: 'Propio',
      descripcion: 'Actividad creada en la aplicación',
      unidad: 'm2',
      precio: '1234.5',
    });
    expect(created.status).toBe(201);
    expect(created.body.item).toEqual({
      id: expect.any(Number),
      contract_id: 1,
      codigo: '1.01',
      categoria: 'Propio',
      descripcion: 'Actividad creada en la aplicación',
      unidad: 'M²',
      precio: '1234.500',
      activo: true,
      contrato: {
        id: 1,
        clave: 'obras_civiles_menores',
        nombre: 'Obras civiles menores',
        grupo_busqueda: 'menores',
      },
    });

    const sameCode = await gerente.agent.post('/api/catalog-items').send({
      contract_id: 1,
      codigo: '1.01',
      categoria: 'Propio',
      descripcion: 'Otra actividad con el mismo código',
      unidad: 'UND',
      precio: '50',
      activo: false,
    });
    expect(sameCode.status).toBe(201);
    expect(sameCode.body.item.codigo).toBe('1.01');
    expect(sameCode.body.item.unidad).toBe('UN');
    expect(sameCode.body.item.precio).toBe('50.000');
    expect(sameCode.body.item.activo).toBe(false);

    const createdInactive = await gerente.agent.post('/api/catalog-items').send({
      contract_id: 3,
      codigo: '3.01',
      categoria: 'Propio',
      descripcion: 'Actividad numérica',
      unidad: 'M3',
      precio: 50,
      activo: false,
    });
    expect(createdInactive.status).toBe(201);
    expect(createdInactive.body.item.precio).toBe('50.000');
    expect(createdInactive.body.item.unidad).toBe('M³');
    expect(createdInactive.body.item.activo).toBe(false);

    const normalizedUnits = [
      ['  kg ', 'KG'],
      ['gl', 'GL'],
      ['Ml', 'ML'],
      ['Día', 'DIA'],
      ['DÍAS', 'DIA'],
      [' vj ', 'VJ'],
    ];
    for (const [index, [unidad, expected]] of normalizedUnits.entries()) {
      const createdUnit = await gerente.agent.post('/api/catalog-items').send({
        contract_id: 1,
        codigo: `U-${index + 1}`,
        categoria: 'Propio',
        descripcion: `Actividad con unidad ${expected} ${index + 1}`,
        unidad,
        precio: '10',
      });
      expect(createdUnit.status).toBe(201);
      expect(createdUnit.body.item.unidad).toBe(expected);
    }

    const updatedUnit = await gerente.agent
      .patch(`/api/catalog-items/${sameCode.body.item.id}`)
      .send({ unidad: ' días ' });
    expect(updatedUnit.status).toBe(200);
    expect(updatedUnit.body.item.unidad).toBe('DIA');

    const updated = await gerente.agent
      .patch(`/api/catalog-items/${created.body.item.id}`)
      .send({
        codigo: '2,5',
        descripcion: 'Actividad editada',
        unidad: 'm³',
        precio: '999.999',
        activo: false,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.item).toMatchObject({
      id: created.body.item.id,
      codigo: '2.5',
      descripcion: 'Actividad editada',
      unidad: 'M³',
      precio: '999.999',
      activo: false,
    });

    const invalidPayloads = [
      {},
      {
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: '1',
      },
      {
        contract_id: 999999,
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: '1',
      },
      { contract_id: 1, codigo: '', categoria: 'C', descripcion: 'x', unidad: 'UN', precio: '1' },
      { contract_id: 1, codigo: 'X', categoria: '', descripcion: 'x', unidad: 'UN', precio: '1' },
      { contract_id: 1, codigo: 'X', categoria: 'C', descripcion: '', unidad: 'UN', precio: '1' },
      { contract_id: 1, codigo: 'X', categoria: 'C', descripcion: 'x', unidad: '', precio: '1' },
      { contract_id: 1, codigo: 'X', categoria: 'C', descripcion: 'x', unidad: 'UN', precio: '-1' },
      {
        contract_id: 1,
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: '1.2345',
      },
      {
        contract_id: 1,
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: 'abc',
      },
      {
        contract_id: 1,
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: '1',
        extra: true,
      },
      {
        contract_id: 1,
        codigo: 'X',
        categoria: 'C',
        descripcion: 'x',
        unidad: 'UN',
        precio: '1234567890123',
      },
    ];
    for (const payload of invalidPayloads) {
      const invalid = await gerente.agent.post('/api/catalog-items').send(payload);
      expect(invalid.status).toBe(400);
    }

    const emptyUpdate = await gerente.agent
      .patch(`/api/catalog-items/${created.body.item.id}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);

    const invalidPrice = await gerente.agent
      .patch(`/api/catalog-items/${created.body.item.id}`)
      .send({ precio: '1.2345' });
    expect(invalidPrice.status).toBe(400);

    const missing = await gerente.agent
      .patch('/api/catalog-items/999999')
      .send({ activo: false });
    expect(missing.status).toBe(404);

    const badId = await gerente.agent.patch('/api/catalog-items/abc').send({ activo: false });
    expect(badId.status).toBe(400);
  });
});
