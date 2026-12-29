import { parse, parseId } from '../../lib/validation.js';
import {
  createWorkerSchema,
  resetPinSchema,
  updateWorkerSchema,
} from './worker.schemas.js';
import * as workerService from './worker.service.js';

export async function list(_request, response) {
  const workers = await workerService.listWorkers();
  response.status(200).json({ workers });
}

export async function create(request, response) {
  const input = parse(createWorkerSchema, request.body);
  const worker = await workerService.createWorker(input);
  response.status(201).json({ worker });
}

export async function update(request, response) {
  const id = parseId(request.params.id);
  const input = parse(updateWorkerSchema, request.body);
  const worker = await workerService.updateWorker({
    targetId: id,
    nombre: input.nombre,
    activo: input.activo,
  });
  response.status(200).json({ worker });
}

export async function resetPin(request, response) {
  const id = parseId(request.params.id);
  const input = parse(resetPinSchema, request.body);
  await workerService.resetWorkerPin({ targetId: id, pin: input.pin });
  response.status(204).end();
}
