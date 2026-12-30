import { z } from 'zod';
import { queryText } from '../../lib/query.js';

export const listOfficesQuerySchema = z
  .object({
    q: queryText({
      max: 150,
      message: 'La búsqueda no puede superar 150 caracteres.',
    }),
  })
  .strict();
