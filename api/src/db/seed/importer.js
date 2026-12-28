import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sequelize } from '../sequelize.js';
import models from '../../models/index.js';
import { parseCsvWithHeader } from './csv.js';

const { CatalogItem, Office } = models;
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const CATALOG_COLUMNS = ['lista', 'fila_origen', 'capitulo', 'descripcion', 'unidad', 'precio_referencia'];
const OFFICE_COLUMNS = ['codigo', 'nombre', 'ciudad'];
const PRICE_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const INTEGER_PATTERN = /^\d+$/;

export const defaultCatalogPath = path.join(repositoryRoot, 'seed', 'catalogo.csv');
export const defaultOfficesPath = path.join(repositoryRoot, 'seed', 'oficinas.csv');

function readTextFile(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function requireText(value, rowNumber, fieldName) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Fila ${rowNumber}: el campo ${fieldName} es obligatorio.`);
  }
  return value;
}

function parseCatalogRecords(filePath) {
  const records = parseCsvWithHeader(readTextFile(filePath), CATALOG_COLUMNS);

  return records.map((record, index) => {
    const rowNumber = index + 2;
    const filaOrigen = requireText(record.fila_origen, rowNumber, 'fila_origen');
    if (!INTEGER_PATTERN.test(filaOrigen)) {
      throw new Error(`Fila ${rowNumber}: fila_origen debe ser un entero no negativo.`);
    }

    const precio = requireText(record.precio_referencia, rowNumber, 'precio_referencia');
    if (!PRICE_PATTERN.test(precio)) {
      throw new Error(
        `Fila ${rowNumber}: precio_referencia debe ser un decimal no negativo de hasta 12 enteros y 2 decimales.`,
      );
    }

    return {
      lista: requireText(record.lista, rowNumber, 'lista'),
      fila_origen: Number(filaOrigen),
      capitulo: requireText(record.capitulo, rowNumber, 'capitulo'),
      descripcion: requireText(record.descripcion, rowNumber, 'descripcion'),
      unidad: requireText(record.unidad, rowNumber, 'unidad'),
      precio_referencia: precio,
    };
  });
}

function parseOfficeRecords(filePath) {
  const records = parseCsvWithHeader(readTextFile(filePath), OFFICE_COLUMNS);

  return records.map((record, index) => {
    const rowNumber = index + 2;
    const ciudad = record.ciudad ?? '';
    if (typeof ciudad !== 'string') {
      throw new Error(`Fila ${rowNumber}: ciudad debe ser texto.`);
    }

    return {
      codigo: requireText(record.codigo, rowNumber, 'codigo'),
      nombre: requireText(record.nombre, rowNumber, 'nombre'),
      ciudad,
    };
  });
}

function catalogKey(item) {
  return `${item.lista}\u0000${item.fila_origen}`;
}

function officeKey(office) {
  return `${office.codigo}\u0000${office.nombre}\u0000${office.ciudad}`;
}

function onlyMissing(records, existingKeys, keyOf) {
  const seen = new Set(existingKeys);
  const missing = [];

  for (const record of records) {
    const key = keyOf(record);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    missing.push(record);
  }

  return missing;
}

export async function importSeed({
  catalogPath = defaultCatalogPath,
  officesPath = defaultOfficesPath,
} = {}) {
  const catalogItems = parseCatalogRecords(catalogPath);
  const offices = parseOfficeRecords(officesPath);

  return sequelize.transaction(async (transaction) => {
    const catalogBefore = await CatalogItem.count({ transaction });
    const existingCatalog = await CatalogItem.findAll({
      attributes: ['lista', 'fila_origen'],
      raw: true,
      transaction,
    });
    const existingCatalogKeys = existingCatalog
      .filter((item) => item.lista !== null && item.fila_origen !== null)
      .map(catalogKey);

    const missingCatalog = onlyMissing(catalogItems, existingCatalogKeys, catalogKey);
    if (missingCatalog.length > 0) {
      await CatalogItem.bulkCreate(missingCatalog, { transaction, ignoreDuplicates: true });
    }
    const catalogAfter = await CatalogItem.count({ transaction });

    const officesBefore = await Office.count({ transaction });
    const existingOffices = await Office.findAll({
      attributes: ['codigo', 'nombre', 'ciudad'],
      raw: true,
      transaction,
    });

    const missingOffices = onlyMissing(offices, existingOffices.map(officeKey), officeKey);
    if (missingOffices.length > 0) {
      await Office.bulkCreate(missingOffices, { transaction, ignoreDuplicates: true });
    }
    const officesAfter = await Office.count({ transaction });

    return {
      catalog: { inserted: catalogAfter - catalogBefore, total: catalogAfter },
      offices: { inserted: officesAfter - officesBefore, total: officesAfter },
    };
  });
}
