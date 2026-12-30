import { z } from 'zod';
import { queryInteger, queryText } from '../../lib/query.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

function isValidDateOnly(value) {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const dateOnlySchema = z
  .string()
  .regex(DATE_PATTERN, 'La fecha debe tener formato YYYY-MM-DD.')
  .refine(isValidDateOnly, 'La fecha no existe.');

const idSchema = z
  .number({ error: 'El identificador debe ser un número entero.' })
  .int('El identificador debe ser un número entero.')
  .min(1, 'El identificador debe ser mayor que cero.');

const optionalNullableDate = dateOnlySchema.nullable().optional();

function optionalNullableText(max, label) {
  return z
    .string()
    .trim()
    .max(max, `${label} no puede superar ${max} caracteres.`)
    .nullable()
    .optional()
    .transform((value) => {
      if (value === undefined) {
        return undefined;
      }
      if (value === null || value === '') {
        return null;
      }
      return value;
    });
}

const nombreField = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(200, 'El nombre no puede superar 200 caracteres.');
const lugarField = z
  .string()
  .trim()
  .min(1, 'El lugar es obligatorio.')
  .max(255, 'El lugar no puede superar 255 caracteres.');
const codigoField = z
  .string()
  .trim()
  .min(1, 'El código no puede estar vacío.')
  .max(50, 'El código no puede superar 50 caracteres.');

const estadoSchema = z.enum(['abierto', 'cerrado', 'cancelado'], {
  error: 'El estado debe ser abierto, cerrado o cancelado.',
});

function uniqueIdList(labelSingular, labelPlural) {
  return z
    .array(idSchema)
    .min(1, `Debes seleccionar al menos ${labelSingular}.`)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: `No se permiten ${labelPlural} repetidos.`,
    });
}

const actividadesSchema = uniqueIdList('una actividad', 'actividades');
const trabajadoresSchema = uniqueIdList('un trabajador', 'trabajadores');

export const createCaseSchema = z
  .object({
    contract_id: idSchema,
    nombre: nombreField,
    codigo: codigoField.optional(),
    lugar: lugarField,
    office_id: idSchema.nullable().optional(),
    ref_externa: optionalNullableText(100, 'La referencia externa'),
    fecha_solicitud: optionalNullableDate,
    fecha_limite: optionalNullableDate,
    fecha_cierre: optionalNullableDate,
    fecha_cierre_gestora: optionalNullableDate,
    estado: estadoSchema.optional(),
    actividades: actividadesSchema,
    trabajadores: trabajadoresSchema,
  })
  .strict();

export const updateCaseSchema = z
  .object({
    contract_id: idSchema.optional(),
    nombre: nombreField.optional(),
    codigo: codigoField.optional(),
    lugar: lugarField.optional(),
    office_id: idSchema.nullable().optional(),
    ref_externa: optionalNullableText(100, 'La referencia externa'),
    fecha_solicitud: optionalNullableDate,
    fecha_limite: optionalNullableDate,
    fecha_cierre: optionalNullableDate,
    fecha_cierre_gestora: optionalNullableDate,
    estado: estadoSchema.optional(),
    actividades: actividadesSchema.optional(),
    trabajadores: trabajadoresSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar.',
  });

export const listCasesQuerySchema = z
  .object({
    q: queryText({
      max: 100,
      message: 'La búsqueda no puede superar 100 caracteres.',
    }),
    estado: z.preprocess((value) => (value === '' ? undefined : value), estadoSchema.optional()),
    limit: queryInteger({
      fallback: 20,
      min: 1,
      max: 100,
      message: 'El límite debe ser un entero entre 1 y 100.',
    }),
    offset: queryInteger({
      fallback: 0,
      min: 0,
      max: 1000000,
      message: 'El desplazamiento debe ser un entero no negativo.',
    }),
  })
  .strict();
