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

  return { ...parsed, DATABASE: database };
}

export const env = parseEnv();
