import {
  formatBogotaDate,
  formatBogotaDateTime,
  formatQuantity,
} from './format.js';

function parseCents(value) {
  const normalized = String(value ?? '0').trim().replace(',', '.');
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(normalized);
  if (!match) {
    return 0n;
  }
  const fraction = (match[2] ?? '').padEnd(2, '0').slice(0, 2);
  return BigInt(match[1]) * 100n + BigInt(fraction);
}

function centsToText(cents) {
  const whole = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, '0');
  return `${whole}.${fraction}`;
}

function compareText(left, right) {
  return String(left ?? '').localeCompare(String(right ?? ''), 'es');
}

export function caseDocumentFileName(codigo, format) {
  const safe =
    String(codigo ?? 'caso')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/gu, '-')
      .replace(/^-+|-+$/gu, '') || 'caso';
  return `caso-${safe}.${format === 'jpg' ? 'jpg' : 'png'}`;
}

export function buildCaseDocument({ caseDetail, sessions, generatedAt = new Date() }) {
  const included = (sessions ?? []).filter(
    (session) => session.estado === 'enviada' && !session.anulada,
  );

  const totals = new Map();
  const rows = included.map((session) => {
    const catalogItemId = session.actividad?.id ?? null;
    const codigo = session.actividad?.codigo ?? '';
    const descripcion = session.actividad?.descripcion ?? 'Sin actividad';
    const unidad = session.unidad;
    const key = `${catalogItemId ?? 'sin-actividad'}\u0000${unidad}`;
    const previous = totals.get(key);
    const cents = parseCents(session.cantidad);
    if (previous) {
      previous.cents += cents;
    } else {
      totals.set(key, {
        catalog_item_id: catalogItemId,
        codigo,
        descripcion,
        unidad,
        cents,
      });
    }

    return {
      id: session.id,
      fecha: formatBogotaDate(session.created_at),
      fecha_hora: formatBogotaDateTime(session.created_at),
      trabajador: session.trabajador?.nombre ?? 'Trabajador no disponible',
      codigo,
      descripcion,
      cantidad: formatQuantity(session.cantidad),
      unidad,
    };
  });

  const totalRows = [...totals.values()]
    .map((row) => ({
      catalog_item_id: row.catalog_item_id,
      codigo: row.codigo,
      descripcion: row.descripcion,
      unidad: row.unidad,
      cantidad: formatQuantity(centsToText(row.cents)),
    }))
    .sort(
      (left, right) =>
        compareText(left.codigo, right.codigo) ||
        compareText(left.descripcion, right.descripcion) ||
        compareText(left.unidad, right.unidad),
    );

  return {
    codigo: caseDetail.codigo,
    nombre: caseDetail.nombre,
    lugar: caseDetail.lugar,
    generado_at: formatBogotaDateTime(generatedAt),
    rows,
    totals: totalRows,
  };
}
