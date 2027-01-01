import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/db/sequelize.js';
import { createMigrator, migrateDownAll, migrateUp } from '../src/db/migrator.js';
import { resetSchema } from './helpers/database.js';

const BUSINESS_TABLES = [
  'case_activities',
  'case_workers',
  'cases',
  'catalog_items',
  'contracts',
  'files',
  'login_attempts',
  'offices',
  'sessions',
  'users',
  'work_session_corrections',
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

  it('crea las trece tablas, se revierte todo y se vuelve a migrar', async () => {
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
    expect(tables).toHaveLength(13);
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
      contracts_clave_unique: 'clave',
      cases_codigo_unique: 'codigo',
      work_sessions_client_uuid_unique: 'client_uuid',
      sessions_token_hash_unique: 'token_hash',
      login_attempts_scope_identifier_unique: 'scope,identifier',
    });
    expect(uniqueIndexes).not.toHaveProperty('catalog_items_lista_fila_origen_unique');

    const [contracts] = await sequelize.query(
      `SELECT id, clave, nombre, grupo_busqueda FROM contracts ORDER BY id`,
    );
    expect(contracts).toEqual([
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

  it('aborta antes de cambiar el esquema si existen catálogos o casos del modelo anterior', async () => {
    await resetSchema();
    await createMigrator().up({ to: '20261228000011-create-login-attempts.js' });

    await sequelize.query(
      `INSERT INTO catalog_items (lista, fila_origen, capitulo, descripcion, unidad, precio_referencia, activo)
       VALUES ('ficticia', 1, 'General', 'Actividad ficticia', 'UN', 10.00, 1)`,
    );
    await expect(migrateUp()).rejects.toThrow(/modelo anterior/u);
    await expectNoSchemaChange();

    await sequelize.query('DELETE FROM catalog_items');
    await sequelize.query(
      `INSERT INTO users (username, password_hash, rol, activo)
       VALUES ('gerente-ficticio', 'hash', 'gerente', 1)`,
    );
    await sequelize.query(
      `INSERT INTO cases (codigo, nombre, lugar, created_by)
       VALUES ('CASO-FICTICIO', 'Caso ficticio', 'Obra ficticia', 1)`,
    );
    await expect(migrateUp()).rejects.toThrow(/modelo anterior/u);
    await expectNoSchemaChange();
  });
});

async function expectNoSchemaChange() {
  const [tables] = await sequelize.query(
    `SELECT TABLE_NAME
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts'`,
  );
  expect(tables).toHaveLength(0);

  const [columns] = await sequelize.query(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'catalog_items'`,
  );
  const names = columns.map((column) => column.COLUMN_NAME);
  expect(names).toContain('capitulo');
  expect(names).toContain('precio_referencia');
  expect(names).not.toContain('contract_id');
  expect(names).not.toContain('codigo');

  const [caseColumns] = await sequelize.query(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cases'`,
  );
  expect(caseColumns.map((column) => column.COLUMN_NAME)).not.toContain('contract_id');
}
