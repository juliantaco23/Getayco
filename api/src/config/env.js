import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repositoryRoot = path.resolve(apiRoot, '..');

dotenv.config({ path: path.join(repositoryRoot, '.env'), quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_TIMEZONE: z
    .string()
    .min(1)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat('es-CO', { timeZone }).format();
        return true;
      } catch {
        return false;
      }
    })
    .default('America/Bogota'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1),
  DB_NAME_TEST: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
  STORAGE_LOCAL_PATH: z.string().trim().min(1).default('./storage'),
  R2_ENDPOINT: z.string().trim().default(''),
  R2_BUCKET: z.string().trim().default(''),
  R2_ACCESS_KEY_ID: z.string().trim().default(''),
  R2_SECRET_ACCESS_KEY: z.string().trim().default(''),
}).superRefine((value, issues) => {
  if (value.NODE_ENV === 'test' || value.STORAGE_DRIVER !== 'r2') {
    return;
  }
  const required = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
  for (const field of required) {
    if (!value[field]) {
      issues.addIssue({
        code: 'custom',
        path: [field],
        message: 'La variable es obligatoria cuando STORAGE_DRIVER es r2.',
      });
    }
  }
  if (value.R2_ENDPOINT) {
    try {
      const url = new URL(value.R2_ENDPOINT);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error('protocolo inválido');
      }
    } catch {
      issues.addIssue({
        code: 'custom',
        path: ['R2_ENDPOINT'],
        message: 'R2_ENDPOINT debe ser una URL válida.',
      });
    }
  }
});

export function parseEnv(source = process.env) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Variables de entorno inválidas o faltantes: ${fields.join(', ')}`);
  }

  const parsed = result.data;
  const database = parsed.NODE_ENV === 'test' ? parsed.DB_NAME_TEST : parsed.DB_NAME;

  if (parsed.NODE_ENV === 'test') {
    if (!database.endsWith('_test')) {
      throw new Error('DB_NAME_TEST debe terminar en _test.');
    }
    if (database === parsed.DB_NAME) {
      throw new Error('DB_NAME_TEST debe ser distinta de DB_NAME.');
    }
  }

  return {
    ...parsed,
    DATABASE: database,
    STORAGE_DRIVER: parsed.NODE_ENV === 'test' ? 'local' : parsed.STORAGE_DRIVER,
    STORAGE_LOCAL_PATH: path.resolve(repositoryRoot, parsed.STORAGE_LOCAL_PATH),
  };
}

export const env = parseEnv();
