import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { env, parseEnv } from '../src/config/env.js';
import { createLocalStorage } from '../src/storage/local-storage.js';
import { createR2Storage } from '../src/storage/r2-storage.js';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tempDirs = [];

async function makeTempDir() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'getayco-storage-'));
  tempDirs.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })));
});

describe('configuración de almacenamiento', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    DB_HOST: 'localhost',
    DB_NAME: 'getayco',
    DB_NAME_TEST: 'getayco_test',
    DB_USER: 'usuario',
    DB_PASSWORD: 'clave',
  };

  it('resuelve la ruta local desde la raíz del repositorio', () => {
    const parsed = parseEnv({ ...baseEnv, STORAGE_DRIVER: 'local', STORAGE_LOCAL_PATH: './storage' });
    expect(parsed.STORAGE_LOCAL_PATH).toBe(path.join(repositoryRoot, 'storage'));
  });

  it('exige las variables de R2 solo fuera de pruebas y cuando el driver es r2', () => {
    const development = { ...baseEnv, NODE_ENV: 'development' };
    expect(() => parseEnv({ ...development, STORAGE_DRIVER: 'r2' })).toThrow(/R2_ENDPOINT/u);
    expect(() =>
      parseEnv({
        ...development,
        STORAGE_DRIVER: 'r2',
        R2_ENDPOINT: 'no-es-url',
        R2_BUCKET: 'bucket',
        R2_ACCESS_KEY_ID: 'llave',
        R2_SECRET_ACCESS_KEY: 'secreto',
      }),
    ).toThrow(/R2_ENDPOINT/u);

    const parsed = parseEnv({
      ...development,
      STORAGE_DRIVER: 'r2',
      R2_ENDPOINT: 'https://cuenta.r2.cloudflarestorage.com',
      R2_BUCKET: 'bucket',
      R2_ACCESS_KEY_ID: 'llave',
      R2_SECRET_ACCESS_KEY: 'secreto',
    });
    expect(parsed.STORAGE_DRIVER).toBe('r2');
  });

  it('fuerza almacenamiento local en pruebas aunque se configure R2', () => {
    const parsed = parseEnv({
      ...baseEnv,
      STORAGE_DRIVER: 'r2',
      STORAGE_LOCAL_PATH: './storage/pruebas',
      R2_ENDPOINT: 'no-es-url',
      R2_ACCESS_KEY_ID: 'llave',
      R2_SECRET_ACCESS_KEY: 'secreto',
    });
    expect(parsed.STORAGE_DRIVER).toBe('local');
    expect(parsed.STORAGE_LOCAL_PATH).toBe(path.join(repositoryRoot, 'storage', 'pruebas'));
  });

  it('la ejecución real de pruebas queda siempre en almacenamiento local temporal', () => {
    expect(env.NODE_ENV).toBe('test');
    expect(env.STORAGE_DRIVER).toBe('local');
    expect(env.STORAGE_LOCAL_PATH.startsWith(os.tmpdir())).toBe(true);
  });
});

describe('almacenamiento local', () => {
  it('guarda, lee y elimina por clave sin permitir rutas fuera del directorio', async () => {
    const directory = await makeTempDir();
    const storage = createLocalStorage(directory);

    await storage.put('sessions/10/clave', Buffer.from('contenido'), 'image/jpeg');
    const stream = await storage.readStream('sessions/10/clave');
    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    expect(Buffer.concat(chunks).toString()).toBe('contenido');
    expect(await storage.signedReadUrl('sessions/10/clave')).toBeNull();

    await storage.remove('sessions/10/clave');
    await expect(storage.readStream('sessions/10/clave')).rejects.toThrow();

    await expect(storage.put('../fuera', Buffer.from('x'), 'image/jpeg')).rejects.toThrow(
      'Clave de almacenamiento inválida.',
    );
    await expect(storage.put('/absoluta', Buffer.from('x'), 'image/jpeg')).rejects.toThrow(
      'Clave de almacenamiento inválida.',
    );
  });
});

describe('almacenamiento R2', () => {
  it('envía las operaciones al cliente S3 y firma la lectura', async () => {
    const calls = [];
    const client = {
      async send(command) {
        calls.push(command);
        if (command.constructor.name === 'GetObjectCommand') {
          return { Body: Readable.from([Buffer.from('audio')]) };
        }
        return {};
      },
    };
    const signerCalls = [];
    const signer = async (s3, command, options) => {
      signerCalls.push({ s3, command, options });
      return 'https://firmada.example/archivo';
    };
    const storage = createR2Storage(
      {
        endpoint: 'https://cuenta.r2.cloudflarestorage.com',
        bucket: 'bucket-privado',
        accessKeyId: 'llave',
        secretAccessKey: 'secreto',
      },
      { client, signer },
    );

    await storage.put('sessions/1/clave', Buffer.from('foto'), 'image/jpeg');
    expect(calls[0].constructor.name).toBe('PutObjectCommand');
    expect(calls[0].input).toMatchObject({
      Bucket: 'bucket-privado',
      Key: 'sessions/1/clave',
      ContentType: 'image/jpeg',
    });

    const stream = await storage.readStream('sessions/1/clave');
    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    expect(Buffer.concat(chunks).toString()).toBe('audio');
    expect(calls[1].constructor.name).toBe('GetObjectCommand');

    await storage.remove('sessions/1/clave');
    expect(calls[2].constructor.name).toBe('DeleteObjectCommand');

    expect(await storage.signedReadUrl('sessions/1/clave', 120)).toBe(
      'https://firmada.example/archivo',
    );
    expect(signerCalls[0].command.input).toEqual({
      Bucket: 'bucket-privado',
      Key: 'sessions/1/clave',
    });
    expect(signerCalls[0].options).toEqual({ expiresIn: 120 });
  });
});
