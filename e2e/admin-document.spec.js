import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { E2E_STORAGE } from './fixtures.js';

const ADMIN_USERNAME = 'gerente_e2e';
const ADMIN_PASSWORD = 'clave-e2e-segura-123';
const DOC_CASE_CODE = 'CASO-E2E-DOC';
const DOC_CASE_NAME =
  'Caso E2E del documento con nombre largo para verificar el encabezado sin recortes FIN-CASO-E2E';
const DOC_CASE_PLACE =
  'Sitio ficticio E2E con ubicación descriptiva muy larga para comprobar el ajuste del texto en el documento del caso FIN-LUGAR-E2E';
const DOC_WORKER_NAME =
  'Trabajador E2E con nombre muy largo para validar el ajuste de texto en la columna del documento FIN-TRABAJADOR-E2E';
const DOC_ACTIVITY_CODE = 'E2E-DOC-LARGO';
const DOC_ACTIVITY_DESCRIPTION =
  'Actividad E2E con descripción muy larga para comprobar que el documento no recorta el texto y lo ajusta en varias líneas dentro de la tabla de sesiones, incluyendo una cadena extensa CONSTRUCCION-DETALLE-TECNICO-FIN-E2E.';
const DOCUMENT_ROWS = 100;

let sequelize;
let models;
let fixture;

function parsePng(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buffer.subarray(0, signature.length).equals(signature)).toBe(true);
  expect(buffer.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function parseJpeg(buffer) {
  expect(buffer[0]).toBe(0xff);
  expect(buffer[1]).toBe(0xd8);
  expect(buffer[2]).toBe(0xff);

  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    let marker = buffer[offset + 1];
    while (marker === 0xff) {
      offset += 1;
      marker = buffer[offset + 1];
    }
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (marker >= 0xd0 && marker <= 0xd8) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    const isStartOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isStartOfFrame) {
      return {
        width: buffer.readUInt16BE(offset + 7),
        height: buffer.readUInt16BE(offset + 5),
      };
    }
    offset += 2 + length;
  }
  throw new Error('No se encontró la cabecera de dimensiones en el JPG.');
}

function expectedImageSize({ clientWidth, clientHeight, scrollHeight }) {
  const preferredRatio = scrollHeight > 0 && scrollHeight <= 8000 ? 2 : 1;
  const ratio =
    scrollHeight > 16384 ? Math.max(16384 / scrollHeight, 0.1) : preferredRatio;
  let width = Math.floor(clientWidth * ratio);
  let height = Math.floor(clientHeight * ratio);

  if (width > 16384 || height > 16384) {
    if (width > 16384 && height > 16384) {
      if (width > height) {
        height *= 16384 / width;
        width = 16384;
      } else {
        width *= 16384 / height;
        height = 16384;
      }
    } else if (width > 16384) {
      height *= 16384 / width;
      width = 16384;
    } else {
      width *= 16384 / height;
      height = 16384;
    }
  }

  return { width: Math.floor(width), height: Math.floor(height) };
}

test.beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_LOCAL_PATH = E2E_STORAGE;
  const database = await import('../api/src/db/sequelize.js');
  const modelsModule = await import('../api/src/models/index.js');
  sequelize = database.createSequelize();
  models = modelsModule.createModels(sequelize);

  const manager = await models.User.findOne({ where: { username: ADMIN_USERNAME } });
  const contract = await models.Contract.findOne({
    where: { clave: 'obras_civiles_menores' },
  });
  if (!manager || !contract) {
    throw new Error('Faltan datos base de la prueba e2e.');
  }

  const [worker] = await models.Worker.findOrCreate({
    where: { nombre: DOC_WORKER_NAME },
    defaults: {
      nombre: DOC_WORKER_NAME,
      pin_hash: 'no-se-usa-en-esta-prueba',
      activo: true,
    },
  });
  const [activity] = await models.CatalogItem.findOrCreate({
    where: { codigo: DOC_ACTIVITY_CODE },
    defaults: {
      contract_id: contract.id,
      codigo: DOC_ACTIVITY_CODE,
      categoria: 'Prueba E2E documento',
      descripcion: DOC_ACTIVITY_DESCRIPTION,
      unidad: 'M²',
      precio: '2500.000',
      activo: true,
    },
  });
  const [caseRecord] = await models.Case.findOrCreate({
    where: { codigo: DOC_CASE_CODE },
    defaults: {
      contract_id: contract.id,
      codigo: DOC_CASE_CODE,
      nombre: DOC_CASE_NAME,
      lugar: DOC_CASE_PLACE,
      estado: 'abierto',
      created_by: manager.id,
    },
  });
  await models.CaseActivity.findOrCreate({
    where: { case_id: caseRecord.id, catalog_item_id: activity.id },
  });
  await models.CaseWorker.findOrCreate({
    where: { case_id: caseRecord.id, worker_id: worker.id },
  });

  fixture = { manager, worker, activity, caseRecord };
});

test.beforeEach(async () => {
  await models.WorkSessionCorrection.destroy({ where: {} });
  await models.File.destroy({ where: {} });
  await models.WorkSession.destroy({ where: {} });
  await models.Session.destroy({ where: {} });
  await models.LoginAttempt.destroy({ where: {} });
});

test.afterAll(async () => {
  await sequelize?.close();
});

test('descarga el documento del caso en PNG y JPG con muchas filas y textos largos', async ({
  page,
}) => {
  test.setTimeout(180_000);

  const { manager, worker, activity, caseRecord } = fixture;
  const base = {
    case_id: caseRecord.id,
    worker_id: worker.id,
    catalog_item_id: activity.id,
    unidad: 'M²',
    tiene_novedad: false,
  };

  await models.WorkSession.bulkCreate(
    Array.from({ length: DOCUMENT_ROWS }, (_, index) => ({
      ...base,
      cantidad: '1.25',
      estado: 'enviada',
      client_uuid: randomUUID(),
      created_at:
        index === DOCUMENT_ROWS - 1
          ? new Date('2027-01-01T05:00:00.000Z')
          : new Date('2027-01-01T04:30:00.000Z'),
    })),
  );
  await models.WorkSession.create({
    ...base,
    cantidad: '999.00',
    estado: 'enviada',
    client_uuid: randomUUID(),
    created_at: new Date('2027-01-01T04:30:00.000Z'),
    voided_by: manager.id,
    voided_at: new Date('2027-01-01T05:00:00.000Z'),
  });
  await models.WorkSession.create({
    ...base,
    cantidad: '888.00',
    estado: 'borrador',
    client_uuid: randomUUID(),
    created_at: new Date('2027-01-01T04:30:00.000Z'),
  });

  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
  await page.getByLabel(/^Usuario/u).fill(ADMIN_USERNAME);
  await page.getByLabel(/^Contraseña/u).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL(/\/admin\/casos$/u);

  await page.goto(`/admin/casos/${caseRecord.id}`);
  await expect(
    page.getByRole('heading', { name: `Sesiones enviadas (${DOCUMENT_ROWS + 1})` }),
  ).toBeVisible();
  await expect(page.getByText('31/12/2026 23:30').first()).toBeVisible();
  await expect(page.getByText('01/01/2027 00:00').first()).toBeVisible();

  const template = page.locator('[data-case-document]');
  await expect(template).toHaveCount(1);

  const templateInfo = await template.evaluate((node) => {
    const tables = node.querySelectorAll('table');
    return {
      rows: tables[0]?.querySelectorAll('tbody tr').length ?? 0,
      text: node.textContent ?? '',
      clientWidth: node.clientWidth,
      clientHeight: node.clientHeight,
      scrollHeight: node.scrollHeight,
    };
  });

  expect(templateInfo.rows).toBe(DOCUMENT_ROWS);
  expect(templateInfo.text).toContain(DOC_CASE_CODE);
  expect(templateInfo.text).toContain(DOC_CASE_NAME);
  expect(templateInfo.text).toContain(DOC_CASE_PLACE);
  expect(templateInfo.text).toContain(DOC_WORKER_NAME);
  expect(templateInfo.text).toContain(DOC_ACTIVITY_DESCRIPTION);
  expect(templateInfo.text).toContain('31/12/2026');
  expect(templateInfo.text).toContain('01/01/2027');
  expect(templateInfo.text).toContain('125,00');
  expect(templateInfo.text).not.toContain('999,00');
  expect(templateInfo.text).not.toContain('888,00');
  expect(templateInfo.text).not.toContain('1.124,00');
  expect(templateInfo.text).not.toContain('$');
  expect(templateInfo.scrollHeight).toBeGreaterThan(6000);
  expect(templateInfo.scrollHeight).toBeLessThan(16384);

  const expectedSize = expectedImageSize(templateInfo);
  expect(expectedSize.width).toBeGreaterThanOrEqual(1000);
  expect(expectedSize.height).toBeGreaterThan(6000);

  async function downloadDocument(buttonName, fileName) {
    const button = page.getByRole('button', { name: buttonName });
    await expect(button).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 120_000 }),
      button.click(),
    ]);
    expect(download.suggestedFilename()).toBe(fileName);
    expect(await download.failure()).toBeNull();
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    return readFile(downloadPath);
  }

  const pngBuffer = await downloadDocument('Documento PNG', 'caso-CASO-E2E-DOC.png');
  expect(pngBuffer.length).toBeGreaterThan(10_000);
  const pngSize = parsePng(pngBuffer);
  expect(pngSize).toEqual(expectedSize);

  const jpgBuffer = await downloadDocument('Documento JPG', 'caso-CASO-E2E-DOC.jpg');
  expect(jpgBuffer.length).toBeGreaterThan(10_000);
  const jpgSize = parseJpeg(jpgBuffer);
  expect(jpgSize).toEqual(expectedSize);

  await expect(page.getByRole('button', { name: 'Documento PNG' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Documento JPG' })).toBeEnabled();
});
