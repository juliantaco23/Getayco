import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'El usuario debe tener al menos 3 caracteres.')
  .max(100, 'El usuario no puede superar 100 caracteres.')
  .regex(/^[a-zA-Z0-9._-]+$/u, 'El usuario solo admite letras, números, punto, guion y guion bajo.');

export const passwordSchema = z
  .string()
  .min(12, 'La contraseña debe tener al menos 12 caracteres.')
  .max(128, 'La contraseña no puede superar 128 caracteres.');

export const pinSchema = z
  .string()
  .regex(/^\d{4}$/u, 'El PIN debe tener exactamente 4 dígitos.');

export const workerNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(150, 'El nombre no puede superar 150 caracteres.');

export const userLoginSchema = z
  .object({
    username: z.string().trim().min(1, 'El usuario es obligatorio.').max(100),
    password: z.string().min(1, 'La contraseña es obligatoria.').max(128),
  })
  .strict();

export const workerLoginSchema = z
  .object({
    nombre: z.string().trim().min(1, 'El nombre es obligatorio.').max(150),
    pin: pinSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'La contraseña actual es obligatoria.').max(128),
    new_password: passwordSchema,
  })
  .strict();
