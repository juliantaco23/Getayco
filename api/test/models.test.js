import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import { migrateFresh } from './helpers/database.js';

const MODELS_BY_TABLE = {
  users: models.User,
  workers: models.Worker,
  sessions: models.Session,
  login_attempts: models.LoginAttempt,
  offices: models.Office,
  contracts: models.Contract,
  catalog_items: models.CatalogItem,
  cases: models.Case,
  case_activities: models.CaseActivity,
  case_workers: models.CaseWorker,
  work_sessions: models.WorkSession,
  work_session_corrections: models.WorkSessionCorrection,
  files: models.File,
};

async function getColumns(table) {
  const [columns] = await sequelize.query(
    `SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table`,
    { replacements: { table } },
  );
  return Object.fromEntries(columns.map((column) => [column.COLUMN_NAME, column]));
}

describe('modelos Sequelize', () => {
  beforeAll(async () => {
    await migrateFresh();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('corresponden con las columnas, nulabilidad y llaves creadas por las migraciones', async () => {
    const [tables] = await sequelize.query(
      `SELECT TABLE_NAME
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'SequelizeMeta'`,
    );
    expect(tables.map((table) => table.TABLE_NAME).sort()).toEqual(Object.keys(MODELS_BY_TABLE).sort());

    for (const [table, Model] of Object.entries(MODELS_BY_TABLE)) {
      expect(Model.getTableName()).toBe(table);

      const dbColumns = await getColumns(table);
      const attributes = Model.getAttributes();
      expect(Object.keys(dbColumns).sort()).toEqual(Object.keys(attributes).sort());

      for (const [name, attribute] of Object.entries(attributes)) {
        expect(dbColumns[name].IS_NULLABLE).toBe(attribute.allowNull ? 'YES' : 'NO');
        expect(dbColumns[name].COLUMN_KEY === 'PRI').toBe(Boolean(attribute.primaryKey));
      }
    }
  });

  it('usa DECIMAL para dinero y cantidades, fechas sin hora en casos y DATETIME para timestamps', async () => {
    const catalogColumns = await getColumns('catalog_items');
    expect(catalogColumns.precio.COLUMN_TYPE).toBe('decimal(15,3)');
    expect(catalogColumns.contract_id.IS_NULLABLE).toBe('NO');
    expect(catalogColumns.codigo.IS_NULLABLE).toBe('NO');

    const caseColumns = await getColumns('cases');
    expect(caseColumns.contract_id.IS_NULLABLE).toBe('NO');

    const sessionColumns = await getColumns('work_sessions');
    expect(sessionColumns.cantidad.COLUMN_TYPE).toBe('decimal(12,2)');
    expect(sessionColumns.created_at.DATA_TYPE).toBe('datetime');
    expect(sessionColumns.edited_at.DATA_TYPE).toBe('datetime');
    expect(sessionColumns.voided_at.DATA_TYPE).toBe('datetime');

    for (const field of ['fecha_solicitud', 'fecha_limite', 'fecha_cierre', 'fecha_cierre_gestora']) {
      expect(caseColumns[field].DATA_TYPE).toBe('date');
    }
  });

  it('declara las asociaciones esperadas', () => {
    const expected = [
      [models.Session, 'user', 'user_id'],
      [models.Session, 'worker', 'worker_id'],
      [models.User, 'auth_sessions', 'user_id'],
      [models.Worker, 'auth_sessions', 'worker_id'],
      [models.Contract, 'catalog_items', 'contract_id'],
      [models.CatalogItem, 'contract', 'contract_id'],
      [models.Contract, 'cases', 'contract_id'],
      [models.Case, 'contract', 'contract_id'],
      [models.Case, 'office', 'office_id'],
      [models.Case, 'creator', 'created_by'],
      [models.WorkSession, 'case', 'case_id'],
      [models.WorkSession, 'worker', 'worker_id'],
      [models.WorkSession, 'catalog_item', 'catalog_item_id'],
      [models.WorkSession, 'editor', 'edited_by'],
      [models.WorkSession, 'voider', 'voided_by'],
      [models.WorkSession, 'corrections', 'work_session_id'],
      [models.WorkSessionCorrection, 'session', 'work_session_id'],
      [models.WorkSessionCorrection, 'corrector', 'corrected_by'],
      [models.File, 'session', 'session_id'],
      [models.CaseActivity, 'case', 'case_id'],
      [models.CaseActivity, 'catalog_item', 'catalog_item_id'],
      [models.CaseWorker, 'case', 'case_id'],
      [models.CaseWorker, 'worker', 'worker_id'],
    ];

    for (const [Model, alias, foreignKey] of expected) {
      expect(Model.associations[alias]).toBeDefined();
      expect(Model.associations[alias].foreignKey).toBe(foreignKey);
    }

    expect(models.Case.associations.activities.through.model).toBe(models.CaseActivity);
    expect(models.Case.associations.workers.through.model).toBe(models.CaseWorker);
  });

  it('permite crear registros relacionados y consultarlos con include', async () => {
    const user = await models.User.create({
      username: 'gerente',
      password_hash: 'hash',
      rol: 'gerente',
    });
    expect(user.activo).toBe(true);

    const worker = await models.Worker.create({ nombre: 'Ana', pin_hash: 'hash' });
    const office = await models.Office.create({ codigo: '10', nombre: 'Oficina Centro' });
    expect(office.ciudad).toBe('');
    const contract = await models.Contract.findByPk(1);
    expect(contract.clave).toBe('obras_civiles_menores');

    const catalogItem = await models.CatalogItem.create({
      contract_id: contract.id,
      codigo: 'A-001',
      categoria: 'General',
      descripcion: 'Actividad de prueba',
      unidad: 'UN',
      precio: '1234.560',
    });
    expect(catalogItem.activo).toBe(true);
    expect(catalogItem.precio).toBe('1234.560');

    const secondCustomItem = await models.CatalogItem.create({
      contract_id: contract.id,
      codigo: 'A-001',
      categoria: 'General',
      descripcion: 'Otra actividad creada en la aplicación',
      unidad: 'UN',
      precio: '50.000',
    });
    expect(secondCustomItem.id).not.toBe(catalogItem.id);

    const createdCase = await models.Case.create({
      contract_id: contract.id,
      codigo: 'CASO-1',
      nombre: 'Caso de prueba',
      lugar: 'Obra',
      office_id: office.id,
      created_by: user.id,
      fecha_solicitud: '2026-12-01',
    });
    expect(createdCase.estado).toBe('abierto');
    expect(createdCase.fecha_solicitud).toBe('2026-12-01');

    await models.CaseActivity.create({ case_id: createdCase.id, catalog_item_id: catalogItem.id });
    await models.CaseWorker.create({ case_id: createdCase.id, worker_id: worker.id });

    const session = await models.WorkSession.create({
      case_id: createdCase.id,
      worker_id: worker.id,
      catalog_item_id: catalogItem.id,
      unidad: 'UN',
      cantidad: '2.50',
      client_uuid: 'uuid-prueba-1',
    });
    expect(session.estado).toBe('borrador');
    expect(session.tiene_novedad).toBe(false);

    const storedSession = await models.WorkSession.findByPk(session.id);
    expect(storedSession.cantidad).toBe('2.50');
    expect(storedSession.created_at).toBeInstanceOf(Date);
    expect(Math.abs(storedSession.created_at.getTime() - Date.now())).toBeLessThan(120000);

    const file = await models.File.create({
      session_id: session.id,
      tipo: 'foto',
      storage_key: 'sessions/1/foto.jpg',
      mime: 'image/jpeg',
      bytes: 2048,
    });
    const storedFile = await models.File.findByPk(file.id);
    expect(storedFile.subido).toBe(false);

    const loadedCase = await models.Case.findByPk(createdCase.id, {
      include: [
        { model: models.Contract, as: 'contract' },
        { model: models.Office, as: 'office' },
        { model: models.User, as: 'creator' },
        { model: models.CatalogItem, as: 'activities' },
        { model: models.Worker, as: 'workers' },
        {
          model: models.WorkSession,
          as: 'sessions',
          include: [{ model: models.File, as: 'files' }],
        },
      ],
    });

    expect(loadedCase.contract.clave).toBe('obras_civiles_menores');
    expect(loadedCase.office.nombre).toBe('Oficina Centro');
    expect(loadedCase.creator.username).toBe('gerente');
    expect(loadedCase.activities.map((item) => item.descripcion)).toEqual(['Actividad de prueba']);
    expect(loadedCase.workers.map((item) => item.nombre)).toEqual(['Ana']);
    expect(loadedCase.sessions).toHaveLength(1);
    expect(loadedCase.sessions[0].files).toHaveLength(1);
    expect(loadedCase.sessions[0].files[0].storage_key).toBe('sessions/1/foto.jpg');
  });
});
