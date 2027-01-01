import fs from 'node:fs/promises';

process.env.NODE_ENV = 'test';

export default async function globalSetup() {
  const { E2E_STORAGE } = await import('./fixtures.js');
  process.env.STORAGE_LOCAL_PATH = E2E_STORAGE;

  const { env } = await import('../api/src/config/env.js');
  const { sequelize } = await import('../api/src/db/sequelize.js');
  const { migrateFresh } = await import('../api/test/helpers/database.js');
  const { default: models } = await import('../api/src/models/index.js');
  const { hashSecret } = await import('../api/src/modules/auth/password.js');
  const {
    E2E_ACTIVITY_DESCRIPTION,
    E2E_CASE_CODE,
    E2E_CASE_NAME,
    E2E_PIN,
    E2E_WORKER_NAME,
  } = await import('./fixtures.js');

  await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
  await migrateFresh();

  const manager = await models.User.create({
    username: 'gerente_e2e',
    password_hash: await hashSecret('clave-e2e-segura-123'),
    rol: 'gerente',
    activo: true,
  });
  const worker = await models.Worker.create({
    nombre: E2E_WORKER_NAME,
    pin_hash: await hashSecret(E2E_PIN),
    activo: true,
  });
  const contract = await models.Contract.findOne({
    where: { clave: 'obras_civiles_menores' },
  });
  if (!contract) {
    throw new Error('No se encontró el contrato base de la migración.');
  }
  const catalogItem = await models.CatalogItem.create({
    contract_id: contract.id,
    codigo: 'E2E-001',
    categoria: 'Prueba',
    descripcion: E2E_ACTIVITY_DESCRIPTION,
    unidad: 'M²',
    precio: '1000.000',
    activo: true,
  });
  const caseRecord = await models.Case.create({
    contract_id: contract.id,
    codigo: E2E_CASE_CODE,
    nombre: E2E_CASE_NAME,
    lugar: 'Sitio ficticio E2E',
    estado: 'abierto',
    created_by: manager.id,
  });
  await models.CaseActivity.create({
    case_id: caseRecord.id,
    catalog_item_id: catalogItem.id,
  });
  await models.CaseWorker.create({
    case_id: caseRecord.id,
    worker_id: worker.id,
  });

  await sequelize.close();
}
