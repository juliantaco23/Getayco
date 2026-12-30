import { parse, parseId } from '../../lib/validation.js';
import { validationError } from '../../lib/errors.js';
import { parseIdempotencyKey, uploadFileSchema } from '../work-sessions/work-session.schemas.js';
import * as fileService from './file.service.js';

export async function upload(request, response) {
  const sessionId = parseId(request.params.id);
  const idempotency = parseIdempotencyKey(request.get('Idempotency-Key'));
  if (idempotency.error) {
    throw validationError({ idempotency_key: idempotency.error });
  }
  const input = parse(uploadFileSchema, { tipo: request.body?.tipo });
  if (!request.file) {
    throw validationError({ archivo: 'Debes enviar un archivo en el campo "archivo".' });
  }

  const result = await fileService.uploadFile({
    sessionId,
    workerId: request.auth.id,
    idempotencyKey: idempotency.key,
    tipo: input.tipo,
    buffer: request.file.buffer,
  });
  response.status(result.created ? 201 : 200).json({ file: result.file });
}
