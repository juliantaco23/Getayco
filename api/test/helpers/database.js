import { sequelize } from '../../src/db/sequelize.js';
import { migrateUp } from '../../src/db/migrator.js';

export async function resetSchema() {
  await sequelize.getQueryInterface().dropAllTables();
}

export async function migrateFresh() {
  await resetSchema();
  await migrateUp();
}
