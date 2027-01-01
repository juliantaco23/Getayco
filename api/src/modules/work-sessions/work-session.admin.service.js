import { Op } from 'sequelize';
import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import { formatDecimal } from '../../lib/decimal.js';
import { serializeAdminWorkSession } from './work-session.admin.serializer.js';

const {
  Case,
  CaseActivity,
  CatalogItem,
  File,
  User,
  WorkSession,
  WorkSessionCorrection,
  Worker,
} = models;

const USER_ATTRIBUTES = ['id', 'username'];
const SESSION_ATTRIBUTES = [
  'id',
  'case_id',
  'worker_id',
  'catalog_item_id',
  'unidad',
  'cantidad',
  'tiene_novedad',
  'estado',
  'created_at',
  'edited_by',
  'edited_at',
  'voided_by',
  'voided_at',
];
const CATALOG_ATTRIBUTES = ['id', 'codigo', 'descripcion', 'unidad'];

async function findActiveCase({ caseId, transaction, lock = false }) {
  const record = await Case.findOne({
    where: { id: caseId, deleted_at: null },
    attributes: ['id'],
    transaction,
    lock: lock ? transaction.LOCK.UPDATE : undefined,
  });
  if (!record) {
    throw notFound('Caso no encontrado.');
  }
  return record;
}

async function loadSerializedSessions({ caseId, sessionId, transaction }) {
  const where = { case_id: caseId, estado: 'enviada' };
  if (sessionId !== undefined) {
    where.id = sessionId;
  }

  const sessions = await WorkSession.findAll({
    where,
    attributes: SESSION_ATTRIBUTES,
    include: [
      { model: Worker, as: 'worker', attributes: ['id', 'nombre'] },
      { model: CatalogItem, as: 'catalog_item', attributes: ['id', 'codigo', 'descripcion'] },
      { model: User, as: 'editor', attributes: USER_ATTRIBUTES },
      { model: User, as: 'voider', attributes: USER_ATTRIBUTES },
    ],
    order: [
      ['created_at', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  });

  const ids = sessions.map((session) => session.id);
  if (ids.length === 0) {
    return [];
  }

  const files = await File.findAll({
    where: { session_id: { [Op.in]: ids } },
    attributes: ['id', 'session_id', 'tipo', 'mime', 'bytes', 'subido'],
    order: [['id', 'ASC']],
    transaction,
  });
  const corrections = await WorkSessionCorrection.findAll({
    where: { work_session_id: { [Op.in]: ids } },
    include: [{ model: User, as: 'corrector', attributes: USER_ATTRIBUTES }],
    order: [['id', 'ASC']],
    transaction,
  });

  const filesBySession = new Map();
  for (const file of files) {
    if (!file.subido) {
      continue;
    }
    const current = filesBySession.get(file.session_id) ?? [];
    current.push(file);
    filesBySession.set(file.session_id, current);
  }

  const correctionsBySession = new Map();
  for (const correction of corrections) {
    const current = correctionsBySession.get(correction.work_session_id) ?? [];
    current.push(correction);
    correctionsBySession.set(correction.work_session_id, current);
  }

  return sessions.map((session) =>
    serializeAdminWorkSession({
      session,
      files: filesBySession.get(session.id) ?? [],
      corrections: correctionsBySession.get(session.id) ?? [],
    }),
  );
}

async function loadTotals({ caseId, transaction }) {
  const grouped = await WorkSession.findAll({
    where: { case_id: caseId, estado: 'enviada', voided_at: null },
    attributes: [
      'catalog_item_id',
      'unidad',
      [sequelize.fn('SUM', sequelize.col('cantidad')), 'total'],
    ],
    group: ['catalog_item_id', 'unidad'],
    raw: true,
    transaction,
  });
  if (grouped.length === 0) {
    return [];
  }

  const items = await CatalogItem.findAll({
    where: { id: { [Op.in]: [...new Set(grouped.map((row) => row.catalog_item_id))] } },
    attributes: ['id', 'codigo', 'descripcion'],
    transaction,
  });
  const itemsById = new Map(items.map((item) => [item.id, item]));

  return grouped
    .map((row) => {
      const item = itemsById.get(row.catalog_item_id);
      return {
        catalog_item_id: row.catalog_item_id,
        codigo: item?.codigo ?? '',
        descripcion: item?.descripcion ?? '',
        unidad: row.unidad,
        cantidad: formatDecimal(row.total, 2),
      };
    })
    .sort(
      (left, right) =>
        left.codigo.localeCompare(right.codigo, 'es') ||
        left.descripcion.localeCompare(right.descripcion, 'es') ||
        left.unidad.localeCompare(right.unidad, 'es'),
    );
}

export async function listCaseSessions({ caseId }) {
  return sequelize.transaction(async (transaction) => {
    await findActiveCase({ caseId, transaction });
    const sessions = await loadSerializedSessions({ caseId, transaction });
    const totals = await loadTotals({ caseId, transaction });
    return { sessions, totals };
  });
}

export async function correctWorkSession({ caseId, sessionId, input, actorId }) {
  return sequelize.transaction(async (transaction) => {
    await findActiveCase({ caseId, transaction, lock: true });
    const session = await WorkSession.findOne({
      where: { id: sessionId, case_id: caseId, estado: 'enviada' },
      attributes: SESSION_ATTRIBUTES,
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!session) {
      throw notFound('Sesión no encontrada.');
    }
    if (session.voided_at) {
      throw conflict('No se puede corregir una sesión anulada.');
    }

    const currentItem = await CatalogItem.findByPk(session.catalog_item_id, {
      attributes: CATALOG_ATTRIBUTES,
      transaction,
    });
    const caseActivity = await CaseActivity.findOne({
      where: { case_id: caseId, catalog_item_id: input.catalog_item_id },
      include: [
        {
          model: CatalogItem,
          as: 'catalog_item',
          attributes: CATALOG_ATTRIBUTES,
          required: true,
        },
      ],
      transaction,
    });
    const nextItem = caseActivity?.catalog_item;
    if (!nextItem) {
      throw validationError({
        catalog_item_id: 'La actividad seleccionada no pertenece al caso.',
      });
    }
    if (!currentItem) {
      throw conflict('La actividad actual de la sesión no existe.');
    }

    const previousQuantity = formatDecimal(session.cantidad, 2);
    const previousUnit = session.unidad;
    if (nextItem.id === session.catalog_item_id && input.cantidad === previousQuantity) {
      throw validationError({ cantidad: 'La corrección no cambia la actividad ni la cantidad.' });
    }

    const correctedAt = new Date();
    await session.update(
      {
        catalog_item_id: nextItem.id,
        unidad: nextItem.unidad,
        cantidad: input.cantidad,
        edited_by: actorId,
        edited_at: correctedAt,
      },
      { transaction },
    );
    await WorkSessionCorrection.create(
      {
        work_session_id: session.id,
        corrected_by: actorId,
        corrected_at: correctedAt,
        previous_catalog_item_id: currentItem.id,
        previous_codigo: currentItem.codigo,
        previous_descripcion: currentItem.descripcion,
        previous_unidad: previousUnit,
        previous_cantidad: previousQuantity,
        new_catalog_item_id: nextItem.id,
        new_codigo: nextItem.codigo,
        new_descripcion: nextItem.descripcion,
        new_unidad: nextItem.unidad,
        new_cantidad: input.cantidad,
      },
      { transaction },
    );

    const [serialized] = await loadSerializedSessions({
      caseId,
      sessionId: session.id,
      transaction,
    });
    return serialized;
  });
}

export async function voidWorkSession({ caseId, sessionId, actorId }) {
  return sequelize.transaction(async (transaction) => {
    await findActiveCase({ caseId, transaction, lock: true });
    const session = await WorkSession.findOne({
      where: { id: sessionId, case_id: caseId, estado: 'enviada' },
      attributes: SESSION_ATTRIBUTES,
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!session) {
      throw notFound('Sesión no encontrada.');
    }
    if (session.voided_at) {
      throw conflict('La sesión ya está anulada.');
    }

    await session.update(
      {
        voided_by: actorId,
        voided_at: new Date(),
      },
      { transaction },
    );

    const [serialized] = await loadSerializedSessions({
      caseId,
      sessionId: session.id,
      transaction,
    });
    return serialized;
  });
}
