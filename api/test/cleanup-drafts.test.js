import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import { sequelize } from '../src/db/sequelize.js';
import models from '../src/models/index.js';
import {
  cleanupExpiredDrafts,
  DRAFT_RETENTION_MS,
} from '../src/modules/work-sessions/cleanup.service.js';
import { getStorage } from '../src/storage/index.js';
import { migrateFresh } from './helpers/database.js';
import { createUser, createWorker } from './helpers/auth.js';
import { clearBusinessTables, createCatalogItem } from './helpers/business.js';

const { Case, CaseActivity, CaseWorker, File, WorkSession } = models;
const execFileAsync = promisify(execFile);
const apiDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAY_MS = 24 * 60 * 60 * 1000;

async function storedFileExists(key) {
  try {
    await fs.access(path.join(env.STORAGE_LOCAL_PATH, ...key.split('/')));
    return true;
  } catch {
    return false;
  }
}

describe('limpieza de borradores vencidos', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  let worker;
  let catalogItem;
  let caseRecord;

  async function createSessionWithFile({ estado, ageDays, key }) {
    const createdAt = new Date(now.getTime() - ageDays * DAY_MS);
    const session = await WorkSession.create({
      case_id: caseRecord.id,
      worker_id: worker.id,
      catalog_item_id: catalogItem.id,
      unidad: 'UN',
      cantidad: '1.00',
      tiene_novedad: false,
      client_uuid: randomUUID(),
      estado,
      created_at: createdAt,
    });
    const storageKey = key ?? `sessions/${session.id}/${randomUUID()}`;
    const storage = getStorage();
    await storage.put(storageKey, Buffer.from('archivo'), 'image/jpeg');
    await File.create({
      session_id: session.id,
      tipo: 'foto',
      storage_key: storageKey,
      mime: 'image/jpeg',
      bytes: 7,
      subido: true,
    });
    return { session, storageKey };
  }

  beforeAll(async () => {
    await migrateFresh();
  });

  beforeEach(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await clearBusinessTables();

    const manager = await createUser({ username: 'gerente', rol: 'gerente' });
    worker = await createWorker({ nombre: 'Trabajador Limpieza', pin: '1234' });
    catalogItem = await createCatalogItem({ codigo: 'L-001', unidad: 'UN' });
    caseRecord = await Case.create({
      contract_id: 1,
      codigo: 'CASO-LIMPIEZA',
      nombre: 'Caso de limpieza',
      lugar: 'Obra',
      estado: 'abierto',
      created_by: manager.id,
    });
    await CaseActivity.create({
      case_id: caseRecord.id,
      catalog_item_id: catalogItem.id,
    });
    await CaseWorker.create({ case_id: caseRecord.id, worker_id: worker.id });
  });

  afterAll(async () => {
    await fs.rm(env.STORAGE_LOCAL_PATH, { recursive: true, force: true });
    await sequelize.close();
  });

  it('elimina solo borradores de más de 7 días con sus filas y objetos almacenados', async () => {
    const oldDraft = await createSessionWithFile({ estado: 'borrador', ageDays: 8 });
    const recentDraft = await createSessionWithFile({ estado: 'borrador', ageDays: 6 });
    const oldSent = await createSessionWithFile({ estado: 'enviada', ageDays: 8 });

    const result = await cleanupExpiredDrafts({ now });
    expect(result).toEqual({ sessionsDeleted: 1, filesDeleted: 1, filesFailed: 0 });

    expect(await WorkSession.findByPk(oldDraft.session.id)).toBeNull();
    expect(await File.count({ where: { session_id: oldDraft.session.id } })).toBe(0);
    expect(await storedFileExists(oldDraft.storageKey)).toBe(false);

    expect(await WorkSession.findByPk(recentDraft.session.id)).not.toBeNull();
    expect(await storedFileExists(recentDraft.storageKey)).toBe(true);
    expect(await WorkSession.findByPk(oldSent.session.id)).not.toBeNull();
    expect(await storedFileExists(oldSent.storageKey)).toBe(true);

    expect(DRAFT_RETENTION_MS).toBe(7 * DAY_MS);
    expect(await cleanupExpiredDrafts({ now })).toEqual({
      sessionsDeleted: 0,
      filesDeleted: 0,
      filesFailed: 0,
    });
  });

  it('informa los fallos al borrar objetos sin dejar borradores antiguos en la base', async () => {
    const oldDraft = await createSessionWithFile({ estado: 'borrador', ageDays: 9 });
    const failingStorage = {
      async remove() {
        throw new Error('sin permiso');
      },
    };

    const result = await cleanupExpiredDrafts({ now, storage: failingStorage });
    expect(result).toEqual({ sessionsDeleted: 1, filesDeleted: 0, filesFailed: 1 });
    expect(await WorkSession.findByPk(oldDraft.session.id)).toBeNull();
    expect(await File.count({ where: { session_id: oldDraft.session.id } })).toBe(0);
  });

  it('funciona mediante el comando de consola npm run db:cleanup-drafts', async () => {
    const oldDraft = await createSessionWithFile({ estado: 'borrador', ageDays: 8 });
    const recentDraft = await createSessionWithFile({ estado: 'borrador', ageDays: 1 });

    const { stdout } = await execFileAsync(
      process.execPath,
      ['src/db/cleanup-drafts-cli.js'],
      {
        cwd: apiDirectory,
        env: { ...process.env, NODE_ENV: 'test' },
      },
    );

    expect(stdout).toContain('Borradores vencidos eliminados: 1');
    expect(stdout).toContain('archivos eliminados: 1');
    expect(await WorkSession.findByPk(oldDraft.session.id)).toBeNull();
    expect(await storedFileExists(oldDraft.storageKey)).toBe(false);
    expect(await WorkSession.findByPk(recentDraft.session.id)).not.toBeNull();
  });
});
