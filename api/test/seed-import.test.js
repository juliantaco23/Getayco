import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sequelize } from '../src/db/sequelize.js';
import {
  CsvValidationError,
  decodeCsvBuffer,
  detectDelimiter,
  parseCsv,
} from '../src/db/seed/csv.js';
import { importSeed } from '../src/db/seed/importer.js';
import {
  CONTRACT_KEYS,
  catalogMatchKey,
  isKnownCatalogUnit,
  normalizeCatalogCode,
  normalizeCatalogUnit,
  parseUnitPrice,
} from '../src/lib/catalog.js';
import models from '../src/models/index.js';
import { migrateFresh } from './helpers/database.js';
import { createCatalogItem } from './helpers/business.js';

const { CatalogItem, Office } = models;

const CATALOG_HEADER = 'Codigo;Categoria;Descripcion;Unidades;Cantidad;Valor unitario';
const COMMA_CATALOG_HEADER = 'Codigo,Categoria,Descripcion,Unidades,Cantidad,Valor unitario';
const OFFICE_HEADER = 'codigo;nombre;ciudad;direccion';

const BASE_OFFICES = `${OFFICE_HEADER}
001;Oficina Ficticia Norte;Ciénaga Ficticia;Calle Ficticia 1
002;Oficina Ficticia Sur;Valle Ficticio;Calle Ficticia 2
;Oficina Ficticia Sin Código;Ciudad Ficticia;
`;

const BASE_CIVIL = `${CATALOG_HEADER}
1,01;General;Actividad ficticia con tildes: áéíóú ñ;M²;NO_USAR;1.234,56789
1,02;General;ACTIVIDAD FICTICIA DOS;M³;1;1.234.567
1,03;General;ACTIVIDAD FICTICIA TRES;m²;;1234
001;General;ACTIVIDAD FICTICIA UN;UND;2;1234,5
`;

const BASE_MAYORES = `${COMMA_CATALOG_HEADER}
"A,01",Categoria Ficticia,ACTIVIDAD MAYORES FICTICIA,M³,1,"1.234,5"
`;

const BASE_ELECTRICAS = `${COMMA_CATALOG_HEADER}
"E,02",Categoria Ficticia,ACTIVIDAD ELÉCTRICA FICTICIA,M2,1,"1234,56"
`;

const BASE_CAJEROS = `${CATALOG_HEADER}
C-1;Categoria Ficticia;ACTIVIDAD CAJEROS FICTICIA;GLOBAL;1;1.234.567
`;

const BASE_LEVANTAMIENTO = `${CATALOG_HEADER}
L-1;Categoría Ficticia;ACTIVIDAD LEVANTAMIENTO FICTICIA;UN;1;50,25
`;

function baseCatalogTexts() {
  return {
    obras_civiles_menores: BASE_CIVIL,
    obras_civiles_mayores: BASE_MAYORES,
    obras_electricas_menores: BASE_ELECTRICAS,
    cajeros: BASE_CAJEROS,
    levantamiento: BASE_LEVANTAMIENTO,
  };
}

function writeFixture({
  offices = BASE_OFFICES,
  catalogs = baseCatalogTexts(),
  officesEncoding = 'win1252',
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'getayco-seed-'));
  const catalogsDirectory = path.join(root, 'catalogos');
  fs.mkdirSync(catalogsDirectory, { recursive: true });

  const officesPath = path.join(root, 'oficinas.csv');
  const encode = officesEncoding === 'win1252' ? 'latin1' : 'utf8';
  fs.writeFileSync(officesPath, Buffer.from(offices, encode));

  for (const clave of CONTRACT_KEYS) {
    const content = catalogs[clave];
    if (content === undefined) {
      continue;
    }
    const buffer =
      typeof content === 'string'
        ? Buffer.from(content, 'latin1')
        : content;
    fs.writeFileSync(path.join(catalogsDirectory, `${clave}.csv`), buffer);
  }

  return { root, officesPath, catalogsDirectory };
}

function cleanupFixture(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

function utf8(text, { bom = false } = {}) {
  return Buffer.from(`${bom ? '\ufeff' : ''}${text}`, 'utf8');
}

function windows1252(text) {
  return Buffer.from(text, 'latin1');
}

function summaryFor(result, clave) {
  return result.catalogs.find((entry) => entry.clave === clave);
}

describe('reglas de catálogo e importador', () => {
  const tempRoots = [];

  beforeEach(async () => {
    await migrateFresh();
  });

  afterAll(async () => {
    for (const root of tempRoots) {
      cleanupFixture(root);
    }
    await sequelize.close();
  });

  function fixture(options) {
    const created = writeFixture(options);
    tempRoots.push(created.root);
    return created;
  }

  it('interpreta precios sin ambigüedad, redondea a peso entero y normaliza códigos y unidades', () => {
    expect(parseUnitPrice('1234')).toBe('1234.000');
    expect(parseUnitPrice('1234,4')).toBe('1234.000');
    expect(parseUnitPrice('1234,5')).toBe('1235.000');
    expect(parseUnitPrice('1234,49')).toBe('1234.000');
    expect(parseUnitPrice('1234,50')).toBe('1235.000');
    expect(parseUnitPrice('1234,56')).toBe('1235.000');
    expect(parseUnitPrice('1234,567')).toBe('1235.000');
    expect(parseUnitPrice('1234,56789')).toBe('1235.000');
    expect(parseUnitPrice('1,2345')).toBe('1.000');
    expect(parseUnitPrice('1.234,567')).toBe('1235.000');
    expect(parseUnitPrice('1.234,56789')).toBe('1235.000');
    expect(parseUnitPrice('1.234.567')).toBe('1234567.000');
    expect(parseUnitPrice('1.234.567,5')).toBe('1234568.000');
    expect(parseUnitPrice('0,5')).toBe('1.000');
    expect(parseUnitPrice('0,499999999999999999999')).toBe('0.000');
    expect(parseUnitPrice('000000000001,5')).toBe('2.000');
    expect(parseUnitPrice('999999999999,4')).toBe('999999999999.000');

    for (const invalid of [
      '1.234',
      '1234.56',
      '1.23,45',
      '12.34.567',
      '1,234,567',
      '1234,',
      ',5',
      '1.2345,67',
      '-1234',
      '$1234',
      '1 234',
      '',
      'abc',
      '1000000000000',
      '999999999999,5',
    ]) {
      expect(parseUnitPrice(invalid), invalid).toBeNull();
    }
    expect(parseUnitPrice(null)).toBeNull();
    expect(parseUnitPrice(1234)).toBeNull();

    expect(normalizeCatalogCode(' 1,01 ')).toBe('1.01');
    expect(normalizeCatalogCode('001')).toBe('001');
    expect(normalizeCatalogCode('A-2,5')).toBe('A-2.5');

    expect(normalizeCatalogUnit('M2')).toBe('M²');
    expect(normalizeCatalogUnit('m²')).toBe('M²');
    expect(normalizeCatalogUnit('M3')).toBe('M³');
    expect(normalizeCatalogUnit('m³')).toBe('M³');
    expect(normalizeCatalogUnit('UND')).toBe('UN');
    expect(normalizeCatalogUnit('  gl ')).toBe('GL');
    expect(normalizeCatalogUnit('KG')).toBe('KG');
    expect(normalizeCatalogUnit('Kg')).toBe('KG');
    expect(normalizeCatalogUnit('kg')).toBe('KG');
    expect(normalizeCatalogUnit('ML')).toBe('ML');
    expect(normalizeCatalogUnit('ml')).toBe('ML');
    expect(normalizeCatalogUnit('DIA')).toBe('DIA');
    expect(normalizeCatalogUnit('Dia')).toBe('DIA');
    expect(normalizeCatalogUnit('Dias')).toBe('DIA');
    expect(normalizeCatalogUnit('DÍA')).toBe('DIA');
    expect(normalizeCatalogUnit(' DÍAS ')).toBe('DIA');
    expect(normalizeCatalogUnit('vj')).toBe('VJ');
    expect(normalizeCatalogUnit('Global')).toBe('Global');
    for (const unit of ['GL', 'KG', 'ML', 'DIA', 'VJ', 'M²', 'M³', 'UN']) {
      expect(isKnownCatalogUnit(unit), unit).toBe(true);
    }
    expect(isKnownCatalogUnit('Global')).toBe(false);

    expect(
      catalogMatchKey({
        codigo: '1,01',
        descripcion: '  ACTIVIDAD   Ficticia  ',
        unidad: 'm2',
      }),
    ).toBe(
      catalogMatchKey({
        codigo: '1.01',
        descripcion: 'actividad ficticia',
        unidad: 'M²',
      }),
    );
  });

  it('decodifica UTF-8 estricto con o sin BOM y cae a Windows-1252', () => {
    const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Descripción', 'utf8')]);
    expect(decodeCsvBuffer(utf8Bom)).toBe('Descripción');
    expect(decodeCsvBuffer(Buffer.from('Descripción', 'utf8'))).toBe('Descripción');

    const encoded1252 = windows1252('Descripción M² M³');
    expect(encoded1252.includes(0xb2)).toBe(true);
    expect(encoded1252.includes(0xb3)).toBe(true);
    expect(decodeCsvBuffer(encoded1252)).toBe('Descripción M² M³');

    expect(detectDelimiter('Codigo;Categoria\n1;2')).toBe(';');
    expect(detectDelimiter('Codigo,Categoria\n"1,01",2')).toBe(',');
    expect(parseCsv('a,b\n"1,5","x""y"', ',')).toEqual([
      ['a', 'b'],
      ['1,5', 'x"y'],
    ]);
  });

  it('importa oficinas y catálogos con tildes, M²/M³ en Windows-1252, comas y BOM; reejecutar no duplica', async () => {
    const { officesPath, catalogsDirectory } = fixture({
      offices: BASE_OFFICES,
      catalogs: {
        obras_civiles_menores: windows1252(BASE_CIVIL),
        obras_civiles_mayores: utf8(BASE_MAYORES),
        obras_electricas_menores: utf8(BASE_ELECTRICAS, { bom: true }),
        cajeros: utf8(BASE_CAJEROS, { bom: true }),
        levantamiento: utf8(BASE_LEVANTAMIENTO),
      },
    });

    const first = await importSeed({ officesPath, catalogsDirectory });
    expect(first.offices).toEqual({
      file: officesPath,
      inserted: 3,
      updated: 0,
      deactivated: 0,
    });
    expect(first.catalogs.map((entry) => entry.clave)).toEqual(CONTRACT_KEYS);
    expect(first.catalogs.map((entry) => entry.inserted)).toEqual([4, 1, 1, 1, 1]);
    expect(first.catalogs.map((entry) => entry.updated)).toEqual([0, 0, 0, 0, 0]);
    expect(first.catalogs.map((entry) => entry.deactivated)).toEqual([0, 0, 0, 0, 0]);
    expect(first.catalogs.map((entry) => entry.file)).toEqual(
      CONTRACT_KEYS.map((clave) => path.join(catalogsDirectory, `${clave}.csv`)),
    );
    expect(summaryFor(first, 'cajeros').unknownUnits).toEqual([{ row: 2, unidad: 'GLOBAL' }]);
    for (const clave of CONTRACT_KEYS.filter((key) => key !== 'cajeros')) {
      expect(summaryFor(first, clave).unknownUnits).toEqual([]);
    }

    expect(await CatalogItem.count()).toBe(8);
    expect(await Office.count()).toBe(3);

    const civilItem = await CatalogItem.findOne({
      where: { contract_id: 1, codigo: '1.01' },
      raw: true,
    });
    expect(civilItem).toMatchObject({
      descripcion: 'Actividad ficticia con tildes: áéíóú ñ',
      unidad: 'M²',
      categoria: 'General',
      precio: '1235.000',
    });
    expect(Boolean(civilItem.activo)).toBe(true);
    expect(civilItem.unidad).toBe('M²');

    const stored = {
      civil1: civilItem,
      civil2: await CatalogItem.findOne({
        where: { contract_id: 1, codigo: '1.02' },
        raw: true,
      }),
      civil3: await CatalogItem.findOne({
        where: { contract_id: 1, codigo: '1.03' },
        raw: true,
      }),
      civilPadded: await CatalogItem.findOne({
        where: { contract_id: 1, codigo: '001' },
        raw: true,
      }),
      mayores: await CatalogItem.findOne({
        where: { contract_id: 2, codigo: 'A.01' },
        raw: true,
      }),
      electricas: await CatalogItem.findOne({
        where: { contract_id: 3, codigo: 'E.02' },
        raw: true,
      }),
      cajeros: await CatalogItem.findOne({
        where: { contract_id: 4, codigo: 'C-1' },
        raw: true,
      }),
      levantamiento: await CatalogItem.findOne({
        where: { contract_id: 5, codigo: 'L-1' },
        raw: true,
      }),
    };

    expect(stored.civil2).toMatchObject({ unidad: 'M³', precio: '1234567.000' });
    expect(stored.civil3).toMatchObject({ unidad: 'M²', precio: '1234.000' });
    expect(stored.civilPadded).toMatchObject({
      codigo: '001',
      unidad: 'UN',
      precio: '1235.000',
    });
    expect(stored.mayores).toMatchObject({
      descripcion: 'ACTIVIDAD MAYORES FICTICIA',
      unidad: 'M³',
      precio: '1235.000',
    });
    expect(stored.electricas).toMatchObject({
      descripcion: 'ACTIVIDAD ELÉCTRICA FICTICIA',
      unidad: 'M²',
      precio: '1235.000',
    });
    expect(stored.cajeros).toMatchObject({
      categoria: 'Categoria Ficticia',
      unidad: 'GLOBAL',
      precio: '1234567.000',
    });
    expect(stored.levantamiento).toMatchObject({
      unidad: 'UN',
      precio: '50.000',
    });

    const firstOffice = await Office.findOne({ where: { codigo: '001' }, raw: true });
    expect(firstOffice).toMatchObject({
      codigo: '001',
      nombre: 'Oficina Ficticia Norte',
      ciudad: 'Ciénaga Ficticia',
    });
    const secondOffice = await Office.findOne({ where: { codigo: '002' }, raw: true });
    expect(secondOffice).toMatchObject({
      codigo: '002',
      nombre: 'Oficina Ficticia Sur',
      ciudad: 'Valle Ficticio',
    });
    const noCodeOffice = await Office.findOne({
      where: { nombre: 'Oficina Ficticia Sin Código' },
      raw: true,
    });
    expect(noCodeOffice).toMatchObject({
      codigo: '',
      nombre: 'Oficina Ficticia Sin Código',
      ciudad: 'Ciudad Ficticia',
    });

    const [priceColumn] = await sequelize.query(
      `SELECT DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'catalog_items'
         AND COLUMN_NAME = 'precio'`,
    );
    expect(priceColumn).toHaveLength(1);
    expect(priceColumn[0].DATA_TYPE).toBe('decimal');
    expect(Number(priceColumn[0].NUMERIC_PRECISION)).toBe(15);
    expect(Number(priceColumn[0].NUMERIC_SCALE)).toBe(3);

    const second = await importSeed({ officesPath, catalogsDirectory });
    expect(second.offices).toEqual({
      file: officesPath,
      inserted: 0,
      updated: 0,
      deactivated: 0,
    });
    for (const entry of second.catalogs) {
      expect(entry.inserted).toBe(0);
      expect(entry.updated).toBe(0);
      expect(entry.deactivated).toBe(0);
    }
    expect(await CatalogItem.count()).toBe(8);
    expect(await Office.count()).toBe(3);
  });

  it('normaliza unidades y actualiza ítems guardados con una unidad equivalente sin duplicarlos ni desactivarlos', async () => {
    const normalizedCatalog = `${CATALOG_HEADER}
U-1;Categoria Ficticia;ACTIVIDAD KG FICTICIA;  kg  ;1;10
U-2;Categoria Ficticia;ACTIVIDAD GL FICTICIA;gl;1;10
U-3;Categoria Ficticia;ACTIVIDAD ML FICTICIA;Ml;1;10
U-4;Categoria Ficticia;ACTIVIDAD DIA FICTICIA;Días;1;10
U-5;Categoria Ficticia;ACTIVIDAD DIA DOS FICTICIA;DÍA;1;10
U-6;Categoria Ficticia;ACTIVIDAD VJ FICTICIA;vj;1;10
`;
    const emptyCatalog = `${CATALOG_HEADER}\n`;
    const { officesPath, catalogsDirectory } = fixture({
      catalogs: {
        obras_civiles_menores: windows1252(normalizedCatalog),
        obras_civiles_mayores: emptyCatalog,
        obras_electricas_menores: emptyCatalog,
        cajeros: emptyCatalog,
        levantamiento: emptyCatalog,
      },
    });
    const existing = await createCatalogItem({
      contract_id: 1,
      codigo: 'U-1',
      categoria: 'Categoria Ficticia',
      descripcion: 'ACTIVIDAD KG FICTICIA',
      unidad: 'kg',
      precio: '10.000',
      activo: true,
    });

    const result = await importSeed({ officesPath, catalogsDirectory });
    expect(summaryFor(result, 'obras_civiles_menores')).toMatchObject({
      inserted: 5,
      updated: 1,
      deactivated: 0,
      unknownUnits: [],
    });

    const stored = await CatalogItem.findAll({
      where: { contract_id: 1 },
      order: [['id', 'ASC']],
      raw: true,
    });
    expect(stored).toHaveLength(6);
    expect(Object.fromEntries(stored.map((item) => [item.codigo, item.unidad]))).toEqual({
      'U-1': 'KG',
      'U-2': 'GL',
      'U-3': 'ML',
      'U-4': 'DIA',
      'U-5': 'DIA',
      'U-6': 'VJ',
    });
    expect(stored.every((item) => Boolean(item.activo))).toBe(true);
    const updated = stored.find((item) => item.id === existing.id);
    expect(updated).toMatchObject({
      id: existing.id,
      codigo: 'U-1',
      unidad: 'KG',
      precio: '10.000',
    });
    expect(Boolean(updated.activo)).toBe(true);

    const again = await importSeed({ officesPath, catalogsDirectory });
    expect(summaryFor(again, 'obras_civiles_menores')).toMatchObject({
      inserted: 0,
      updated: 0,
      deactivated: 0,
      unknownUnits: [],
    });
    expect(await CatalogItem.count()).toBe(6);
  });

  it('actualiza, inserta y desactiva faltantes sin borrar; el CSV prevalece sobre ediciones', async () => {
    const initial = fixture();
    await importSeed(initial);

    const edited = await CatalogItem.findOne({
      where: { contract_id: 1, codigo: '1.01' },
    });
    const removed = await CatalogItem.findOne({
      where: { contract_id: 1, codigo: '1.02' },
    });
    const custom = await createCatalogItem({
      contract_id: 1,
      codigo: 'CUSTOM',
      categoria: 'Propia',
      descripcion: 'ACTIVIDAD CREADA EN LA APLICACIÓN',
      unidad: 'UN',
      precio: '999.000',
    });

    await edited.update({
      categoria: 'Categoría editada en la aplicación',
      precio: '777.000',
      activo: false,
    });

    const changedCivil = `${CATALOG_HEADER}
1,01;General;Actividad ficticia con tildes: áéíóú ñ;M²;NO_USAR;2.000,5
1,03;General;ACTIVIDAD FICTICIA TRES;M2;;1234
001;General;ACTIVIDAD FICTICIA UN;UND;2;1234,5
N,01;Categoría Nueva;ACTIVIDAD NUEVA FICTICIA;m2;1;77,7
`;

    const changed = fixture({
      catalogs: {
        ...baseCatalogTexts(),
        obras_civiles_menores: windows1252(changedCivil),
      },
    });

    const result = await importSeed(changed);
    expect(summaryFor(result, 'obras_civiles_menores')).toMatchObject({
      inserted: 1,
      updated: 1,
      deactivated: 2,
    });
    for (const clave of CONTRACT_KEYS.filter((key) => key !== 'obras_civiles_menores')) {
      expect(summaryFor(result, clave)).toMatchObject({
        inserted: 0,
        updated: 0,
        deactivated: 0,
      });
    }
    expect(result.offices.inserted).toBe(0);

    const restored = await CatalogItem.findByPk(edited.id);
    expect(restored.categoria).toBe('General');
    expect(restored.precio).toBe('2001.000');
    expect(restored.activo).toBe(true);
    expect(restored.descripcion).toBe('Actividad ficticia con tildes: áéíóú ñ');
    expect(restored.unidad).toBe('M²');

    const storedRemoved = await CatalogItem.findByPk(removed.id);
    expect(storedRemoved).not.toBeNull();
    expect(storedRemoved.activo).toBe(false);

    const storedCustom = await CatalogItem.findByPk(custom.id);
    expect(storedCustom).not.toBeNull();
    expect(storedCustom.activo).toBe(false);

    const inserted = await CatalogItem.findOne({
      where: { contract_id: 1, codigo: 'N.01' },
    });
    expect(inserted).toMatchObject({
      categoria: 'Categoría Nueva',
      descripcion: 'ACTIVIDAD NUEVA FICTICIA',
      unidad: 'M²',
      precio: '78.000',
      activo: true,
    });

    expect(await CatalogItem.count()).toBe(10);

    const again = await importSeed(changed);
    expect(again.offices.inserted).toBe(0);
    for (const entry of again.catalogs) {
      expect(entry.inserted).toBe(0);
      expect(entry.updated).toBe(0);
      expect(entry.deactivated).toBe(0);
    }
  });

  it('rechaza combinaciones repetidas con igual o distinto precio y no importa nada', async () => {
    for (const secondPrice of ['10,5', '11,25']) {
      const duplicatedCivil = `${CATALOG_HEADER}
1,01;General;Actividad Ficticia Repetida;UN;1;10,5
1,01;General;  actividad   ficticia repetida ;UND;1;${secondPrice}
`;
      const { officesPath, catalogsDirectory } = fixture({
        catalogs: {
          ...baseCatalogTexts(),
          obras_civiles_menores: windows1252(duplicatedCivil),
        },
      });

      let captured;
      try {
        await importSeed({ officesPath, catalogsDirectory });
      } catch (error) {
        captured = error;
      }
      expect(captured).toBeInstanceOf(CsvValidationError);
      expect(captured.message).toMatch(/obras_civiles_menores\.csv/u);
      expect(captured.message).toContain('filas 2, 3');
      expect(captured.message).toContain('obras_civiles_menores.csv: fila 2');
      expect(captured.message).toContain('obras_civiles_menores.csv: fila 3');
      expect(captured.row).toBe(2);
      expect(captured.issues).toHaveLength(2);
      expect(await CatalogItem.count()).toBe(0);
      expect(await Office.count()).toBe(0);
    }
  });

  it('reporta todas las filas inválidas de todos los archivos sin mostrar su contenido y revierte todo', async () => {
    const invalidOffices = `${OFFICE_HEADER}
001;Oficina Ficticia Válida;Ciudad Ficticia;Calle Ficticia 1
002;;CONTENIDO SECRETO OFICINA;
003;Oficina Ficticia Extra;Ciudad Ficticia;Calle Ficticia 3;Columna extra
`;
    const invalidLevantamiento = `${CATALOG_HEADER}
L-1;Categoría Ficticia;ACTIVIDAD LEVANTAMIENTO FICTICIA;UN;1;50,25
L-2;Categoría Ficticia;ACTIVIDAD CON PRECIO AMBIGUO;UN;1;1.234
L-3;Categoría Ficticia;ACTIVIDAD CON PRECIO INVÁLIDO;UN;1;1234.56
L-4;;ACTIVIDAD SIN CATEGORÍA SECRETA;UN;1;10,5
`;
    const invalidCajeros = `${CATALOG_HEADER}
C-1;;ACTIVIDAD CAJEROS SECRETA;UN;1;10,5
C-2;Categoría Ficticia;ACTIVIDAD CAJEROS DOS;UN;1;12.34
`;
    const invalidFixture = fixture({
      offices: invalidOffices,
      catalogs: {
        ...baseCatalogTexts(),
        levantamiento: windows1252(invalidLevantamiento),
        cajeros: utf8(invalidCajeros),
      },
    });

    let captured;
    try {
      await importSeed({
        officesPath: invalidFixture.officesPath,
        catalogsDirectory: invalidFixture.catalogsDirectory,
      });
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(CsvValidationError);
    expect(captured.issues).toHaveLength(7);
    expect(captured.file).toBe(invalidFixture.officesPath);
    expect(captured.row).toBe(3);
    for (const expectedIssue of [
      `${invalidFixture.officesPath}: fila 3`,
      `${invalidFixture.officesPath}: fila 4`,
      `${path.join(invalidFixture.catalogsDirectory, 'levantamiento.csv')}: fila 3`,
      `${path.join(invalidFixture.catalogsDirectory, 'levantamiento.csv')}: fila 4`,
      `${path.join(invalidFixture.catalogsDirectory, 'levantamiento.csv')}: fila 5`,
      `${path.join(invalidFixture.catalogsDirectory, 'cajeros.csv')}: fila 2`,
      `${path.join(invalidFixture.catalogsDirectory, 'cajeros.csv')}: fila 3`,
    ]) {
      expect(captured.message).toContain(expectedIssue);
    }
    for (const hiddenContent of [
      'CONTENIDO SECRETO OFICINA',
      'ACTIVIDAD CON PRECIO AMBIGUO',
      'ACTIVIDAD CON PRECIO INVÁLIDO',
      'ACTIVIDAD SIN CATEGORÍA SECRETA',
      'ACTIVIDAD CAJEROS SECRETA',
      '1.234',
      '1234.56',
      '12.34',
    ]) {
      expect(captured.message).not.toContain(hiddenContent);
    }
    expect(await CatalogItem.count()).toBe(0);
    expect(await Office.count()).toBe(0);
  });
});
