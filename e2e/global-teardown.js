import fs from 'node:fs/promises';

process.env.NODE_ENV = 'test';

export default async function globalTeardown() {
  const { E2E_STORAGE } = await import('./fixtures.js');
  process.env.STORAGE_LOCAL_PATH = E2E_STORAGE;

  const { env } = await import('../api/src/config/env.js');
  const { sequelize } = await import('../api/src/db/sequelize.js');

  await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
  await sequelize.close();
}
