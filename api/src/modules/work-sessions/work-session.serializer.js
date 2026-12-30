import { formatDecimal } from '../../lib/decimal.js';

export function serializeFile(file) {
  return {
    id: file.id,
    tipo: file.tipo,
    mime: file.mime,
    bytes: file.bytes,
    subido: Boolean(file.subido),
  };
}

export function serializeWorkSession(session, files = []) {
  return {
    id: session.id,
    case_id: session.case_id,
    catalog_item_id: session.catalog_item_id,
    unidad: session.unidad,
    cantidad: formatDecimal(session.cantidad, 2),
    tiene_novedad: Boolean(session.tiene_novedad),
    client_uuid: session.client_uuid,
    estado: session.estado,
    created_at:
      session.created_at instanceof Date
        ? session.created_at.toISOString()
        : session.created_at,
    files: [...files].sort((left, right) => left.id - right.id).map(serializeFile),
  };
}
