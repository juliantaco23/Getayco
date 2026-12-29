import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/db/sequelize.js';
import { migrateDownAll, migrateUp } from '../src/db/migrator.js';
import { resetSchema } from './helpers/database.js';

const BUSINESS_TABLES = [
  'case_activities',
  'case_workers',
  'cases',
  'catalog_items',
  'files',
  'login_attempts',
  'offices',
  'sessions',
  'users',
  'work_sessions',
  'workers',
];

async function listBusinessTables() {
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'SequelizeMeta'`,
  );
  return rows.map((row) => row.TABLE_NAME).sort();
}

describe('migraciones', () => {
  beforeAll(async () => {
    await resetSchema();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('crea las once tablas, se revierte todo y se vuelve a migrar', async () => {
    await migrateUp();
    expect(await listBusinessTables()).toEqual(BUSINESS_TABLES);

    await migrateDownAll();
    expect(await listBusinessTables()).toEqual([]);

    await migrateUp();
    expect(await listBusinessTables()).toEqual(BUSINESS_TABLES);

    const [tables] = await sequelize.query(
      `SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'SequelizeMeta'`,
    );
    expect(tables).toHaveLength(11);
    for (const table of tables) {
      expect(table.ENGINE).toBe('InnoDB');
      expect(table.TABLE_COLLATION).toBe('utf8mb4_0900_ai_ci');
    }

    const [indexes] = await sequelize.query(
      `SELECT TABLE_NAME, INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS index_columns
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY'
       GROUP BY TABLE_NAME, INDEX_NAME`,
    );
    const uniqueIndexes = Object.fromEntries(
      indexes.map((index) => [index.INDEX_NAME, index.index_columns]),
    );
    expect(uniqueIndexes).toMatchObject({
      users_username_unique: 'username',
      workers_nombre_unique: 'nombre',
      offices_codigo_nombre_ciudad_unique: 'codigo,nombre,ciudad',
      catalog_items_lista_fila_origen_unique: 'lista,fila_origen',
      cases_codigo_unique: 'codigo',
      work_sessions_client_uuid_unique: 'client_uuid',
      sessions_token_hash_unique: 'token_hash',
      login_attempts_scope_identifier_unique: 'scope,identifier',
    });
  });

  it('impide sesiones sin un único principal', async () => {
    const [constraints] = await sequelize.query(
      `SELECT CONSTRAINT_NAME
       FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'sessions'
         AND CONSTRAINT_TYPE = 'CHECK'`,
    );
    expect(constraints.map((row) => row.CONSTRAINT_NAME)).toContain('sessions_single_principal');
  });
});
