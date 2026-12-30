import { parse, parseId } from '../../lib/validation.js';
import { createWorkSessionSchema } from './work-session.schemas.js';
import * as workSessionService from './work-session.service.js';

export async function create(request, response) {
  const input = parse(createWorkSessionSchema, request.body);
  const result = await workSessionService.createWorkSession({
    input,
    workerId: request.auth.id,
  });
  response.status(result.created ? 201 : 200).json({ session: result.session });
}

export async function submit(request, response) {
  const sessionId = parseId(request.params.id);
  const session = await workSessionService.submitWorkSession({
    sessionId,
    workerId: request.auth.id,
  });
  response.status(200).json({ session });
}
