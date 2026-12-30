import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker, loginUser, loginWorker } from './helpers/auth.js';
import { clearBusinessTables, createOffice } from './helpers/business.js';

describe('oficinas', () => {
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

  it('exige autenticación y devuelve 403 al trabajador', async () => {
    const anonymous = await request(app).get('/api/offices');
    expect(anonymous.status).toBe(401);

    const worker = await loginWorker(app, 'Ana');
    expect((await worker.agent.get('/api/offices')).status).toBe(403);
    expect((await worker.agent.get('/api/offices').query({ q: 'ficticio' })).status).toBe(403);

    const gerente = await loginUser(app, 'gerente');
    expect((await gerente.agent.get('/api/offices')).status).toBe(200);
    const admin = await loginUser(app, 'admin');
    expect((await admin.agent.get('/api/offices')).status).toBe(200);
  });

  it('busca por código, nombre o ciudad sin distinguir tildes ni mayúsculas', async () => {
    const north = await createOffice({
      codigo: '010',
      nombre: 'Edificio Ficticio Norte',
      ciudad: 'Ciénaga Ficticia',
    });
    const south = await createOffice({
      codigo: '020',
      nombre: 'Sede Ficticia Sur',
      ciudad: 'Valle Ficticio',
    });
    const east = await createOffice({
      codigo: '030',
      nombre: 'Oficina Ficticia Oriente',
      ciudad: 'Ciénaga Ficticia',
    });

    const gerente = await loginUser(app, 'gerente');

    const all = await gerente.agent.get('/api/offices');
    expect(all.status).toBe(200);
    expect(all.body.offices.map((office) => office.id)).toEqual([north.id, south.id, east.id]);

    const byName = await gerente.agent
      .get('/api/offices')
      .query({ q: 'edificio ficticio' });
    expect(byName.body.offices.map((office) => office.id)).toEqual([north.id]);

    const byCity = await gerente.agent.get('/api/offices').query({ q: 'VALLE FICTICIO' });
    expect(byCity.body.offices.map((office) => office.id)).toEqual([south.id]);

    const byCode = await gerente.agent.get('/api/offices').query({ q: '020' });
    expect(byCode.body.offices.map((office) => office.id)).toEqual([south.id]);

    const bySharedCity = await gerente.agent.get('/api/offices').query({ q: 'cienaga' });
    expect(bySharedCity.body.offices.map((office) => office.id)).toEqual([north.id, east.id]);

    const accented = await gerente.agent.get('/api/offices').query({ q: 'CIÉNAGA' });
    expect(accented.body.offices.map((office) => office.id)).toEqual([north.id, east.id]);

    const empty = await gerente.agent.get('/api/offices').query({ q: '   ' });
    expect(empty.body.offices).toHaveLength(3);

    const literal = await createOffice({ codigo: '040', nombre: '100% Real', ciudad: 'Neiva' });
    const wildcard = await gerente.agent.get('/api/offices').query({ q: '100%' });
    expect(wildcard.body.offices.map((office) => office.id)).toEqual([literal.id]);

    const invalid = await gerente.agent.get('/api/offices').query({ q: 'x'.repeat(151) });
    expect(invalid.status).toBe(400);
  });
});
