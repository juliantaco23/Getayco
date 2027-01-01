import models from '../../src/models/index.js';
import { clearAuthTables } from './auth.js';

const {
  Case,
  CaseActivity,
  CaseWorker,
  CatalogItem,
  File,
  Office,
  WorkSession,
  WorkSessionCorrection,
} = models;

export async function clearBusinessTables() {
  await WorkSessionCorrection.destroy({ where: {} });
  await File.destroy({ where: {} });
  await WorkSession.destroy({ where: {} });
  await CaseWorker.destroy({ where: {} });
  await CaseActivity.destroy({ where: {} });
  await Case.destroy({ where: {} });
  await CatalogItem.destroy({ where: {} });
  await Office.destroy({ where: {} });
  await clearAuthTables();
}

export async function createCatalogItem({
  contract_id = 1,
  codigo = 'A-001',
  categoria = 'General',
  descripcion = 'Actividad de prueba',
  unidad = 'UN',
  precio = '1000.000',
  activo = true,
} = {}) {
  return CatalogItem.create({
    contract_id,
    codigo,
    categoria,
    descripcion,
    unidad,
    precio,
    activo,
  });
}

export async function createOffice({
  codigo = '001',
  nombre = 'Oficina Centro',
  ciudad = 'Ciudad Ejemplo',
} = {}) {
  return Office.create({ codigo, nombre, ciudad });
}
