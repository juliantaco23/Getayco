import { parse, parseId } from '../../lib/validation.js';
import {
  createCaseSchema,
  listCasesQuerySchema,
  updateCaseSchema,
} from './case.schemas.js';
import * as caseService from './case.service.js';

export async function list(request, response) {
  const query = parse(listCasesQuerySchema, request.query);
  const result =
    request.auth.kind === 'worker'
      ? await caseService.listWorkerCases({ workerId: request.auth.id, ...query })
      : await caseService.listCases(query);
  response.status(200).json(result);
}

export async function detail(request, response) {
  const caseId = parseId(request.params.id);
  const found =
    request.auth.kind === 'worker'
      ? await caseService.getWorkerCase({ caseId, workerId: request.auth.id })
      : await caseService.getCase({ caseId });
  response.status(200).json({ case: found });
}

export async function create(request, response) {
  const input = parse(createCaseSchema, request.body);
  const created = await caseService.createCase({
    input,
    actorId: request.auth.id,
  });
  response.status(201).json({ case: created });
}

export async function update(request, response) {
  const caseId = parseId(request.params.id);
  const input = parse(updateCaseSchema, request.body);
  const updated = await caseService.updateCase({ caseId, input });
  response.status(200).json({ case: updated });
}

export async function remove(request, response) {
  const caseId = parseId(request.params.id);
  await caseService.deleteCase({ caseId });
  response.status(204).end();
}
