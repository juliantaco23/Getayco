import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkStorage, formatStorageCheck } from '../src/storage/check.js';
import { createLocalStorage } from '../src/storage/local-storage.js';

const tempDirs = [];

async function makeTempDir() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'getayco-storage-check-'));
  tempDirs.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })),
  );
});

function createFakeR2({ signedUrl, failSign = false } = {}) {
  const objects = new Map();
  return {
    driver: 'r2',
    objects,
    signedCalls: [],
    async put(key, body) {
      objects.set(key, Buffer.from(body));
    },
    async readStream(key) {
      if (!objects.has(key)) {
        throw new Error('no existe');
      }
      return Readable.from([objects.get(key)]);
    },
    async signedReadUrl(key, expiresInSeconds) {
      this.signedCalls.push({ key, expiresInSeconds });
      if (failSign) {
        throw new Error(`No se pudo firmar ${signedUrl}`);
      }
      return signedUrl;
    },
    async remove(key) {
      objects.delete(key);
    },
  };
}

describe('comprobación del almacenamiento', () => {
  it('escribe, lee y borra en local sin comprobar URL firmada', async () => {
    const directory = await makeTempDir();
    const storage = createLocalStorage(directory);
    const result = await checkStorage({ storage, key: 'healthchecks/prueba-local' });

    expect(result).toEqual({
      driver: 'local',
      checks: {
        upload: 'ok',
        read: 'ok',
        signedUrl: 'not_applicable',
        delete: 'ok',
      },
      ok: true,
    });
    await expect(fs.access(path.join(directory, 'healthchecks', 'prueba-local'))).rejects.toThrow();
    const output = formatStorageCheck(result);
    expect(output).toContain('URL firmada: no aplica');
    expect(output).not.toContain(directory);
  });

  it('en R2 sube, lee, prueba la URL firmada y borra sin mostrar la URL', async () => {
    const signedUrl = 'https://r2.example/healthchecks/objeto?X-Amz-Signature=secreto';
    const storage = createFakeR2({ signedUrl });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => Buffer.from('getayco-storage-check'),
    }));

    const result = await checkStorage({
      storage,
      fetchImpl,
      key: 'healthchecks/prueba-r2',
    });

    expect(result).toEqual({
      driver: 'r2',
      checks: { upload: 'ok', read: 'ok', signedUrl: 'ok', delete: 'ok' },
      ok: true,
    });
    expect(fetchImpl).toHaveBeenCalledWith(signedUrl, { method: 'GET' });
    expect(storage.signedCalls).toEqual([
      { key: 'healthchecks/prueba-r2', expiresInSeconds: 60 },
    ]);
    expect(storage.objects.size).toBe(0);
    const output = formatStorageCheck(result);
    expect(output).not.toContain(signedUrl);
    expect(output).not.toContain('X-Amz-Signature');
    expect(output).not.toContain('healthchecks/prueba-r2');
  });

  it('borra el objeto y no filtra la URL aunque falle la lectura de la URL firmada', async () => {
    const signedUrl = 'https://r2.example/objeto?X-Amz-Signature=no-filtrar';
    const storage = createFakeR2({ signedUrl });
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      arrayBuffer: async () => Buffer.from('error'),
    }));

    const result = await checkStorage({
      storage,
      fetchImpl,
      key: 'healthchecks/fallo',
    });

    expect(result.ok).toBe(false);
    expect(result.checks).toEqual({
      upload: 'ok',
      read: 'ok',
      signedUrl: 'error',
      delete: 'ok',
    });
    expect(storage.objects.size).toBe(0);
    expect(JSON.stringify(result)).not.toContain('X-Amz-Signature');
    expect(formatStorageCheck(result)).not.toContain('no-filtrar');
  });

  it('borra el objeto y oculta la URL cuando el firmador falla', async () => {
    const signedUrl = 'https://r2.example/objeto?X-Amz-Signature=no-filtrar';
    const storage = createFakeR2({ signedUrl, failSign: true });
    const fetchImpl = vi.fn();

    const result = await checkStorage({
      storage,
      fetchImpl,
      key: 'healthchecks/firma-fallida',
    });

    expect(result.ok).toBe(false);
    expect(result.checks.signedUrl).toBe('error');
    expect(result.checks.delete).toBe('ok');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(storage.objects.size).toBe(0);
    expect(JSON.stringify(result)).not.toContain('X-Amz-Signature');
    expect(formatStorageCheck(result)).not.toContain('no-filtrar');
  });
});
