import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize } from '../src/db/sequelize.js';

describe('GET /health', () => {
  afterAll(async () => {
    await sequelize.close();
  });

  it('responde 200 cuando la base de prueba está disponible', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.body).toEqual({ status: 'ok', database: 'up' });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('responde 503 sin exponer el detalle del error si falla la base', async () => {
    const app = createApp({
      checkDatabase: async () => {
        throw new Error('detalle interno que no debe salir');
      },
    });

    const response = await request(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'error', database: 'down' });
    expect(JSON.stringify(response.body)).not.toContain('detalle interno');
  });
});
