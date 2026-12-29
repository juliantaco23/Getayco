import { z } from 'zod';
import { validationError } from './errors.js';

z.config(z.locales.es());

export function parseId(value, field = 'id') {
  const text = String(value ?? '');
  const id = Number(text);
  if (!/^\d+$/u.test(text) || !Number.isSafeInteger(id) || id < 1) {
    throw validationError({ [field]: 'Identificador inválido.' });
  }
  return id;
}

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    if (!(key in fields)) {
      fields[key] = issue.message;
    }
  }
  throw validationError(fields);
}
