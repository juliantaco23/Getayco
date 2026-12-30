import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import { formatDecimal } from '../../lib/decimal.js';
import { assertWorkerCaseAccess } from './work-session.access.js';
import { serializeWorkSession } from './work-session.serializer.js';

const { CaseActivity, CatalogItem, File, WorkSession } = models;

const FILE_ATTRIBUTES = ['id', 'tipo', 'mime', 'bytes', 'subido'];

async function loadSessionFiles(sessionId, transaction) {
  return File.findAll({
    where: { session_id: sessionId },
    attributes: FILE_ATTRIBUTES,
    transaction,
  });
}

function matchesCreatePayload(session, input) {
  return (
    session.case_id === input.case_id &&
    session.catalog_item_id === input.catalog_item_id &&
    formatDecimal(session.cantidad, 2) === input.cantidad &&
    Boolean(session.tiene_novedad) === input.tiene_novedad
  );
}

async function resolveExistingCreate({ existing, input, workerId, transaction }) {
  if (existing.worker_id !== workerId || !matchesCreatePayload(existing, input)) {
    throw conflict('Ya existe una sesión con ese identificador.');
  }
  const files = await loadSessionFiles(existing.id, transaction);
  return { session: serializeWorkSession(existing, files), created: false };
}

export async function createWorkSession({ input, workerId }) {
  try {
    return await sequelize.transaction(async (transaction) => {
      const existing = await WorkSession.findOne({
        where: { client_uuid: input.client_uuid },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (existing) {
        return resolveExistingCreate({ existing, input, workerId, transaction });
      }

      await assertWorkerCaseAccess({
        caseId: input.case_id,
        workerId,
        transaction,
      });

      const activity = await CaseActivity.findOne({
        where: {
          case_id: input.case_id,
          catalog_item_id: input.catalog_item_id,
        },
        include: [
          {
            model: CatalogItem,
            as: 'catalog_item',
            attributes: ['id', 'unidad'],
          },
        ],
        transaction,
      });
      if (!activity?.catalog_item) {
        throw validationError({
          catalog_item_id: 'La actividad seleccionada no pertenece al caso.',
        });
      }

      const created = await WorkSession.create(
        {
          case_id: input.case_id,
          worker_id: workerId,
          catalog_item_id: input.catalog_item_id,
          unidad: activity.catalog_item.unidad,
          cantidad: input.cantidad,
          tiene_novedad: input.tiene_novedad,
          client_uuid: input.client_uuid,
          estado: 'borrador',
        },
        { transaction },
      );
      await created.reload({ transaction });

      return {
        session: serializeWorkSession(created, []),
        created: true,
      };
    });
  } catch (error) {
    if (error?.name === 'SequelizeUniqueConstraintError') {
      const existing = await WorkSession.findOne({
        where: { client_uuid: input.client_uuid },
      });
      if (existing) {
        return resolveExistingCreate({ existing, input, workerId });
      }
    }
    throw error;
  }
}

export async function submitWorkSession({ sessionId, workerId }) {
  return sequelize.transaction(async (transaction) => {
    const session = await WorkSession.findOne({
      where: { id: sessionId, worker_id: workerId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!session) {
      throw notFound('Sesión no encontrada.');
    }

    const files = await loadSessionFiles(session.id, transaction);
    if (session.estado === 'enviada') {
      return serializeWorkSession(session, files);
    }

    await assertWorkerCaseAccess({
      caseId: session.case_id,
      workerId,
      transaction,
    });

    if (files.some((file) => !file.subido)) {
      throw conflict('La sesión tiene archivos pendientes de subir.');
    }
    const photos = files.filter((file) => file.tipo === 'foto');
    const audios = files.filter((file) => file.tipo === 'audio');
    if (photos.length === 0) {
      throw conflict('La sesión debe tener al menos una foto para enviarse.');
    }
    if (session.tiene_novedad && audios.length !== 1) {
      throw conflict('La sesión requiere un audio de novedad para enviarse.');
    }
    if (!session.tiene_novedad && audios.length !== 0) {
      throw conflict('La sesión no puede tener audio si no tiene novedad.');
    }

    await session.update({ estado: 'enviada' }, { transaction });
    return serializeWorkSession(session, files);
  });
}
