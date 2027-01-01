import { z } from 'zod';
import { cantidadSchema, idSchema } from './work-session.schemas.js';

export const correctWorkSessionSchema = z
  .object({
    catalog_item_id: idSchema,
    cantidad: cantidadSchema,
  })
  .strict();
