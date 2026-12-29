import { z } from 'zod';
import { passwordSchema, usernameSchema } from '../auth/auth.schemas.js';

export const createUserSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    rol: z.enum(['admin', 'gerente']),
  })
  .strict();

export const updateUserSchema = z
  .object({
    activo: z.boolean(),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    new_password: passwordSchema,
  })
  .strict();
