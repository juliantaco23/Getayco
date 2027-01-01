import { parse, parseId } from '../../lib/validation.js';
import { correctWorkSessionSchema } from './work-session.admin.schemas.js';
import * as adminService from './work-session.admin.service.js';

export async function list(request, response) {
  const caseId = parseId(request.params.caseId);
  const result = await adminService.listCaseSessions({ caseId });
  response.status(200).json(result);
}

export async function correct(request, response) {
  const caseId = parseId(request.params.caseId);
  const sessionId = parseId(request.params.sessionId);
  const input = parse(correctWorkSessionSchema, request.body);
  const session = await adminService.correctWorkSession({
    caseId,
    sessionId,
    input,
    actorId: request.auth.id,
  });
  response.status(200).json({ session });
}

export async function voidSession(request, response) {
  const caseId = parseId(request.params.caseId);
  const sessionId = parseId(request.params.sessionId);
  const session = await adminService.voidWorkSession({
    caseId,
    sessionId,
    actorId: request.auth.id,
  });
  response.status(200).json({ session });
}
