import { z } from 'zod';

function integerQueryValue({ min, max, message }) {
  return z
    .string()
    .regex(/^\d+$/u, message)
    .transform((value) => Number(value))
    .refine((value) => Number.isSafeInteger(value) && value >= min && value <= max, message);
}

export function queryInteger({ fallback, min, max, message }) {
  return z.preprocess(
    (value) => (value === undefined || value === '' ? String(fallback) : value),
    integerQueryValue({ min, max, message }),
  );
}

export function queryOptionalInteger({ min, max, message }) {
  return z.preprocess(
    (value) => (value === undefined || value === '' ? undefined : value),
    integerQueryValue({ min, max, message }).optional(),
  );
}

export function queryRequiredInteger({ min, max, message }) {
  return integerQueryValue({ min, max, message });
}

export function queryText({ max, message }) {
  return z
    .string()
    .max(max, message)
    .optional()
    .transform((value) => {
      if (value === undefined) {
        return undefined;
      }
      const trimmed = value.trim();
      return trimmed === '' ? undefined : trimmed;
    });
}

export function queryBoolean({ message }) {
  return z
    .string()
    .refine((value) => value === 'true' || value === 'false', message)
    .transform((value) => value === 'true')
    .optional();
}
