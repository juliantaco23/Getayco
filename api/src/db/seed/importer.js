import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sequelize } from '../sequelize.js';
import models from '../../models/index.js';
import { formatDecimal } from '../../lib/decimal.js';
import {
  CONTRACT_KEYS,
  catalogMatchKey,
  isKnownCatalogUnit,
  normalizeCatalogCode,
  normalizeCatalogUnit,
  parseUnitPrice,
} from '../../lib/catalog.js';
import { CsvValidationError, decodeCsvBuffer, detectDelimiter, parseCsv } from './csv.js';

const { CatalogItem, Contract, Office } = models;
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const CATALOG_HEADERS = [
  'Codigo',
  'Categoria',
  'Descripcion',
  'Unidades',
  'Cantidad',
  'Valor unitario',
];
const OFFICE_HEADERS = ['codigo', 'nombre', 'ciudad'];
const OFFICE_HEADERS_WITH_ADDRESS = ['codigo', 'nombre', 'ciudad', 'direccion'];

export const defaultOfficesPath = path.join(repositoryRoot, 'seed', 'oficinas.csv');
export const defaultCatalogsDirectory = path.join(repositoryRoot, 'seed', 'catalogos');

function displayPath(filePath) {
  const absolutePath = path.resolve(filePath);
  const relative = path.relative(repositoryRoot, absolutePath);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  return absolutePath;
}

function rowError(file, row, message) {
  return new CsvValidationError(`${file}: fila ${row}: ${message}`, { file, row });
}

function makeIssue(file, row, message) {
  const issue = { file, message };
  if (row !== undefined) {
    issue.row = row;
  }
  return issue;
}

function collectRowIssue(issues, file, rowNumber, error) {
  if (!(error instanceof CsvValidationError)) {
    throw error;
  }
  const prefix = `${file}: fila ${rowNumber}: `;
  const message = error.message.startsWith(prefix)
    ? error.message.slice(prefix.length)
    : error.message;
  issues.push(makeIssue(file, rowNumber, message));
}

function formatIssue(issue) {
  return issue.row === undefined
    ? `${issue.file}: ${issue.message}`
    : `${issue.file}: fila ${issue.row}: ${issue.message}`;
}

function buildValidationError(issues) {
  const [first] = issues;
  const heading =
    issues.length === 1
      ? 'Se encontró un error en los datos iniciales:'
      : `Se encontraron ${issues.length} errores en los datos iniciales:`;
  const details = issues.map((issue) => `- ${formatIssue(issue)}`).join('\n');
  return new CsvValidationError(`${heading}\n${details}`, {
    file: first.file,
    row: first.row,
    issues,
  });
}

function readCsv(filePath, issues) {
  const file = displayPath(filePath);
  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch {
    issues.push(makeIssue(file, undefined, 'no se pudo leer el archivo.'));
    return null;
  }
  const text = decodeCsvBuffer(buffer);
  const delimiter = detectDelimiter(text);
  let rows;
  try {
    rows = parseCsv(text, delimiter);
  } catch (error) {
    issues.push(makeIssue(file, undefined, error.message));
    return null;
  }
  if (rows.length === 0) {
    issues.push(makeIssue(file, undefined, 'falta la fila de encabezados.'));
    return null;
  }
  return { file, rows };
}

function headerMatches(header, expected) {
  return (
    header.length === expected.length &&
    expected.every((column, index) => header[index].trim() === column)
  );
}

function requireCell(value, file, row, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') {
    throw rowError(file, row, `el campo ${label} es obligatorio.`);
  }
  return text;
}

function requireMaxCharacters(value, max, file, row, label) {
  if ([...value].length > max) {
    throw rowError(file, row, `el campo ${label} no puede superar ${max} caracteres.`);
  }
  return value;
}

function parseOfficeRecords(filePath, issues) {
  const file = displayPath(filePath);
  const csv = readCsv(filePath, issues);
  if (!csv) {
    return { file, records: [] };
  }
  const { rows } = csv;
  const header = rows[0].map((column) => column.trim());
  const hasAddress = headerMatches(header, OFFICE_HEADERS_WITH_ADDRESS);
  if (!hasAddress && !headerMatches(header, OFFICE_HEADERS)) {
    issues.push(
      makeIssue(
        file,
        undefined,
        `encabezado inválido; se esperaban ${OFFICE_HEADERS.join(', ')}.`,
      ),
    );
    return { file, records: [] };
  }

  const records = [];
  for (let index = 1; index < rows.length; index += 1) {
    const rowNumber = index + 1;
    const row = rows[index];
    try {
      if (row.length !== header.length) {
        throw rowError(file, rowNumber, 'cantidad de columnas inválida.');
      }
      const codigo = requireMaxCharacters(
        (row[0] ?? '').trim(),
        50,
        file,
        rowNumber,
        'codigo',
      );
      const nombre = requireMaxCharacters(
        requireCell(row[1], file, rowNumber, 'nombre'),
        150,
        file,
        rowNumber,
        'nombre',
      );
      const ciudad = requireMaxCharacters(
        (row[2] ?? '').trim(),
        100,
        file,
        rowNumber,
        'ciudad',
      );
      records.push({ codigo, nombre, ciudad });
    } catch (error) {
      collectRowIssue(issues, file, rowNumber, error);
    }
  }
  return { file, records };
}

function parseCatalogRecords(filePath, issues) {
  const file = displayPath(filePath);
  const csv = readCsv(filePath, issues);
  if (!csv) {
    return { file, records: [], unknownUnits: [] };
  }
  const { rows } = csv;
  const header = rows[0].map((column) => column.trim());
  if (!headerMatches(header, CATALOG_HEADERS)) {
    issues.push(
      makeIssue(
        file,
        undefined,
        `encabezado inválido; se esperaban ${CATALOG_HEADERS.join(', ')}.`,
      ),
    );
    return { file, records: [], unknownUnits: [] };
  }

  const records = [];
  const unknownUnits = [];
  const seenKeys = new Map();
  const duplicateRows = new Map();

  for (let index = 1; index < rows.length; index += 1) {
    const rowNumber = index + 1;
    const row = rows[index];
    try {
      if (row.length !== CATALOG_HEADERS.length) {
        throw rowError(file, rowNumber, 'cantidad de columnas inválida.');
      }

      const codigo = normalizeCatalogCode(
        requireMaxCharacters(
          requireCell(row[0], file, rowNumber, 'Codigo'),
          100,
          file,
          rowNumber,
          'Codigo',
        ),
      );
      const categoria = requireMaxCharacters(
        requireCell(row[1], file, rowNumber, 'Categoria'),
        255,
        file,
        rowNumber,
        'Categoria',
      );
      const descripcion = requireCell(row[2], file, rowNumber, 'Descripcion');
      if (Buffer.byteLength(descripcion, 'utf8') > 65535) {
        throw rowError(file, rowNumber, 'el campo Descripcion excede el tamaño permitido.');
      }
      const rawUnit = requireMaxCharacters(
        requireCell(row[3], file, rowNumber, 'Unidades'),
        20,
        file,
        rowNumber,
        'Unidades',
      );
      const unidad = normalizeCatalogUnit(rawUnit);
      const precio = parseUnitPrice(row[5]);
      if (precio === null) {
        throw rowError(file, rowNumber, 'valor unitario inválido o ambiguo.');
      }

      if (!isKnownCatalogUnit(rawUnit)) {
        unknownUnits.push({ row: rowNumber, unidad: rawUnit });
      }

      const key = catalogMatchKey({ codigo, descripcion, unidad });
      if (seenKeys.has(key)) {
        const firstRow = seenKeys.get(key);
        const group = duplicateRows.get(key) ?? [firstRow];
        group.push(rowNumber);
        duplicateRows.set(key, group);
      } else {
        seenKeys.set(key, rowNumber);
      }

      records.push({ codigo, categoria, descripcion, unidad, precio, key });
    } catch (error) {
      collectRowIssue(issues, file, rowNumber, error);
    }
  }

  for (const group of duplicateRows.values()) {
    const rowsList = group.join(', ');
    for (const rowNumber of group) {
      issues.push(
        makeIssue(
          file,
          rowNumber,
          `combinación repetida de código, descripción y unidad en las filas ${rowsList}.`,
        ),
      );
    }
  }

  return { file, records, unknownUnits };
}

function officeKey(office) {
  return `${office.codigo}\u0000${office.nombre}\u0000${office.ciudad}`;
}

async function importOffices({ officesPath, transaction }) {
  const { file, records } = parseOfficeRecords(officesPath);
  const existing = await Office.findAll({
    attributes: ['codigo', 'nombre', 'ciudad'],
    raw: true,
    transaction,
  });
  const seen = new Set(existing.map(officeKey));
  const missing = [];
  for (const record of records) {
    const key = officeKey(record);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    missing.push(record);
  }
  if (missing.length > 0) {
    await Office.bulkCreate(missing, { transaction });
  }
  return {
    file,
    inserted: missing.length,
    updated: 0,
    deactivated: 0,
  };
}

async function importContractCatalog({ contract, parsed, transaction }) {
  const existing = await CatalogItem.findAll({
    where: { contract_id: contract.id },
    transaction,
  });
  const existingByKey = new Map();
  for (const item of existing) {
    const key = catalogMatchKey({
      codigo: item.codigo,
      descripcion: item.descripcion,
      unidad: item.unidad,
    });
    const group = existingByKey.get(key) ?? [];
    group.push(item);
    existingByKey.set(key, group);
  }
  for (const group of existingByKey.values()) {
    group.sort((left, right) => left.id - right.id);
  }

  let inserted = 0;
  let updated = 0;
  let deactivated = 0;
  const matchedKeys = new Set();

  for (const record of parsed.records) {
    matchedKeys.add(record.key);
    const candidates = existingByKey.get(record.key) ?? [];
    const primary = candidates[0];
    for (const duplicate of candidates.slice(1)) {
      if (duplicate.activo) {
        await duplicate.update({ activo: false }, { transaction });
        deactivated += 1;
      }
    }

    if (primary) {
      const changes = {};
      if (primary.codigo !== record.codigo) {
        changes.codigo = record.codigo;
      }
      if (primary.categoria !== record.categoria) {
        changes.categoria = record.categoria;
      }
      if (primary.descripcion !== record.descripcion) {
        changes.descripcion = record.descripcion;
      }
      if (primary.unidad !== record.unidad) {
        changes.unidad = record.unidad;
      }
      if (formatDecimal(primary.precio, 3) !== record.precio) {
        changes.precio = record.precio;
      }
      if (!primary.activo) {
        changes.activo = true;
      }
      if (Object.keys(changes).length > 0) {
        await primary.update(changes, { transaction });
        updated += 1;
      }
    } else {
      await CatalogItem.create(
        {
          contract_id: contract.id,
          codigo: record.codigo,
          categoria: record.categoria,
          descripcion: record.descripcion,
          unidad: record.unidad,
          precio: record.precio,
          activo: true,
        },
        { transaction },
      );
      inserted += 1;
    }
  }

  for (const [key, candidates] of existingByKey) {
    if (matchedKeys.has(key)) {
      continue;
    }
    for (const item of candidates) {
      if (item.activo) {
        await item.update({ activo: false }, { transaction });
        deactivated += 1;
      }
    }
  }

  return {
    clave: contract.clave,
    contract_id: contract.id,
    file: parsed.file,
    inserted,
    updated,
    deactivated,
    unknownUnits: parsed.unknownUnits,
  };
}

export async function importSeed({
  officesPath = defaultOfficesPath,
  catalogsDirectory = defaultCatalogsDirectory,
} = {}) {
  const contracts = await Contract.findAll({
    attributes: ['id', 'clave', 'nombre', 'grupo_busqueda'],
    order: [['id', 'ASC']],
  });
  const contractsByClave = new Map(contracts.map((contract) => [contract.clave, contract]));

  for (const clave of CONTRACT_KEYS) {
    if (!contractsByClave.has(clave)) {
      throw new Error(`Falta el contrato ${clave} en la base de datos. Ejecuta las migraciones.`);
    }
  }

  const issues = [];
  const officesParsed = parseOfficeRecords(officesPath, issues);
  const catalogsParsed = CONTRACT_KEYS.map((clave) => ({
    contract: contractsByClave.get(clave),
    parsed: parseCatalogRecords(path.join(catalogsDirectory, `${clave}.csv`), issues),
  }));
  if (issues.length > 0) {
    throw buildValidationError(issues);
  }

  return sequelize.transaction(async (transaction) => {
    const offices = await importOffices({
      officesPath,
      transaction,
    });

    const catalogs = [];
    for (const { contract, parsed } of catalogsParsed) {
      catalogs.push(await importContractCatalog({ contract, parsed, transaction }));
    }

    return {
      offices: {
        file: officesParsed.file,
        inserted: offices.inserted,
        updated: offices.updated,
        deactivated: offices.deactivated,
      },
      catalogs,
    };
  });
}
