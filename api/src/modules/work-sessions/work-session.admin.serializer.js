import { formatDecimal } from '../../lib/decimal.js';

function isoDate(value) {
  if (!value) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function serializeUser(user) {
  if (!user) {
    return null;
  }
  return { id: user.id, username: user.username };
}

function serializeCorrection(correction) {
  return {
    id: correction.id,
    corregida_por: serializeUser(correction.corrector),
    corregida_at: isoDate(correction.corrected_at),
    anterior: {
      catalog_item_id: correction.previous_catalog_item_id,
      codigo: correction.previous_codigo,
      descripcion: correction.previous_descripcion,
      unidad: correction.previous_unidad,
      cantidad: formatDecimal(correction.previous_cantidad, 2),
    },
    nueva: {
      catalog_item_id: correction.new_catalog_item_id,
      codigo: correction.new_codigo,
      descripcion: correction.new_descripcion,
      unidad: correction.new_unidad,
      cantidad: formatDecimal(correction.new_cantidad, 2),
    },
  };
}

export function serializeAdminWorkSession({ session, files = [], corrections = [] }) {
  return {
    id: session.id,
    case_id: session.case_id,
    created_at: isoDate(session.created_at),
    trabajador: session.worker
      ? { id: session.worker.id, nombre: session.worker.nombre }
      : null,
    actividad: session.catalog_item
      ? {
          id: session.catalog_item.id,
          codigo: session.catalog_item.codigo,
          descripcion: session.catalog_item.descripcion,
        }
      : null,
    unidad: session.unidad,
    cantidad: formatDecimal(session.cantidad, 2),
    tiene_novedad: Boolean(session.tiene_novedad),
    estado: session.estado,
    anulada: Boolean(session.voided_at),
    anulada_por: serializeUser(session.voider),
    anulada_at: isoDate(session.voided_at),
    correcciones: [...corrections]
      .sort((left, right) => left.id - right.id)
      .map(serializeCorrection),
    archivos: [...files]
      .sort((left, right) => left.id - right.id)
      .map((file) => ({
        id: file.id,
        tipo: file.tipo,
        mime: file.mime,
        bytes: file.bytes,
      })),
  };
}
