import models from '../../models/index.js';
import { notFound } from '../../lib/errors.js';

const { Case, Worker } = models;

export async function assertWorkerCaseAccess({ caseId, workerId, transaction }) {
  const record = await Case.findOne({
    where: { id: caseId, estado: 'abierto', deleted_at: null },
    attributes: ['id'],
    include: [
      {
        model: Worker,
        as: 'workers',
        attributes: [],
        where: { id: workerId },
        through: { attributes: [] },
        required: true,
      },
    ],
    transaction,
  });
  if (!record) {
    throw notFound('Caso no encontrado.');
  }
  return record;
}
