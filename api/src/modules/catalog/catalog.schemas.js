import { z } from 'zod';
import { decimalTextSchema } from '../../lib/decimal.js';
import { normalizeCatalogCode, normalizeCatalogUnit } from '../../lib/catalog.js';
import {
  queryBoolean,
  queryInteger,
  queryOptionalInteger,
  queryRequiredInteger,
  queryText,
} from '../../lib/query.js';

const contractIdSchema = z
  .number({ error: 'El contrato debe ser un número entero.' })
  .int('El contrato debe ser un número entero.')
  .min(1, 'El contrato debe ser mayor que cero.');

const codigoField = z
  .string()
  .trim()
  .min(1, 'El código es obligatorio.')
  .max(100, 'El código no puede superar 100 caracteres.')
  .transform(normalizeCatalogCode);

const catalogItemFields = {
  contract_id: contractIdSchema,
  codigo: codigoField,
  categoria: z
    .string()
    .trim()
    .min(1, 'La categoría es obligatoria.')
    .max(255, 'La categoría no puede superar 255 caracteres.'),
  descripcion: z
    .string()
    .trim()
    .min(1, 'La descripción es obligatoria.')
    .max(2000, 'La descripción no puede superar 2000 caracteres.'),
  unidad: z
    .string()
    .trim()
    .min(1, 'La unidad es obligatoria.')
    .max(20, 'La unidad no puede superar 20 caracteres.')
    .transform(normalizeCatalogUnit),
  precio: decimalTextSchema,
};

export const createCatalogItemSchema = z
  .object({
    ...catalogItemFields,
    activo: z.boolean().optional(),
  })
  .strict();

export const updateCatalogItemSchema = z
  .object({
    contract_id: catalogItemFields.contract_id.optional(),
    codigo: catalogItemFields.codigo.optional(),
    categoria: catalogItemFields.categoria.optional(),
    descripcion: catalogItemFields.descripcion.optional(),
    unidad: catalogItemFields.unidad.optional(),
    precio: catalogItemFields.precio.optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Debes enviar al menos un campo para actualizar.',
  });

const searchSchema = queryText({
  max: 200,
  message: 'La búsqueda no puede superar 200 caracteres.',
});

export const listCatalogItemsQuerySchema = z
  .object({
    q: searchSchema,
    contract_id: queryOptionalInteger({
      min: 1,
      max: 4294967295,
      message: 'El contrato debe ser un entero positivo.',
    }),
    activo: queryBoolean({ message: 'El filtro activo debe ser true o false.' }),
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

export const searchCatalogItemsQuerySchema = z
  .object({
    contract_id: queryRequiredInteger({
      min: 1,
      max: 4294967295,
      message: 'El contrato debe ser un entero positivo.',
    }),
    q: z
      .string()
      .trim()
      .min(1, 'La búsqueda debe tener al menos 1 carácter.')
      .max(200, 'La búsqueda no puede superar 200 caracteres.'),
  })
  .strict();
