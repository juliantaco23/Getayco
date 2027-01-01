import { z } from 'zod';
import { formatDecimal } from '../../lib/decimal.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export const idSchema = z
  .number({ error: 'El identificador debe ser un número entero.' })
  .int('El identificador debe ser un número entero.')
  .min(1, 'El identificador debe ser mayor que cero.');

const clientUuidSchema = z
  .string({ error: 'Debes enviar un identificador de sesión.' })
  .trim()
  .regex(UUID_PATTERN, 'El identificador debe ser un UUID válido.')
  .transform((value) => value.toLowerCase());

export const cantidadSchema = z
  .union([z.string(), z.number().finite()], {
    error: 'La cantidad debe ser un número.',
  })
  .transform((value) => (typeof value === 'number' ? String(value) : value.trim().replace(',', '.')))
  .refine((value) => /^\d{1,10}(\.\d{1,2})?$/u.test(value), {
    message: 'La cantidad debe ser un número positivo con hasta 2 decimales.',
  })
  .refine((value) => !/^0+(\.0{1,2})?$/u.test(value), {
    message: 'La cantidad debe ser mayor que cero.',
  })
  .transform((value) => formatDecimal(value, 2));

export const createWorkSessionSchema = z
  .object({
    client_uuid: clientUuidSchema,
    case_id: idSchema,
    catalog_item_id: idSchema,
    cantidad: cantidadSchema,
    tiene_novedad: z.boolean({ error: 'Debes indicar si hubo novedad.' }),
  })
  .strict();

export const uploadFileSchema = z
  .object({
    tipo: z.enum(['foto', 'audio'], {
      error: 'El tipo de archivo debe ser foto o audio.',
    }),
  })
  .strict();

export function parseIdempotencyKey(value) {
  const result = clientUuidSchema.safeParse(value ?? '');
  if (!result.success) {
    return {
      key: null,
      error: 'La cabecera Idempotency-Key debe ser un UUID válido.',
    };
  }
  return { key: result.data, error: null };
}
