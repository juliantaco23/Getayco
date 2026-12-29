import { z } from 'zod';
import { pinSchema, workerNameSchema } from '../auth/auth.schemas.js';

export const createWorkerSchema = z
  .object({
    nombre: workerNameSchema,
    pin: pinSchema,
  })
  .strict();

export const updateWorkerSchema = z
  .object({
    nombre: workerNameSchema.optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.nombre !== undefined || value.activo !== undefined, {
    message: 'Debes enviar al menos un campo para actualizar.',
  });

export const resetPinSchema = z
  .object({
    pin: pinSchema,
  })
  .strict();
