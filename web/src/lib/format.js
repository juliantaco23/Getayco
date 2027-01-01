import { normalizeCatalogCode } from './catalog.js';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const BOGOTA_TIME_ZONE = 'America/Bogota';
const bogotaFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BOGOTA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function bogotaParts(value) {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = {};
  for (const part of bogotaFormatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  return parts;
}

export function formatBogotaDate(value) {
  const parts = bogotaParts(value);
  if (!parts) {
    return value ? String(value) : '—';
  }
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatBogotaDateTime(value) {
  const parts = bogotaParts(value);
  if (!parts) {
    return value ? String(value) : '—';
  }
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatQuantity(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const normalized = String(value).trim().replace(',', '.');
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(normalized);
  if (!match) {
    return String(value);
  }
  const whole = match[1].replace(/^0+(?=\d)/u, '') || '0';
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, '.');
  const fraction = (match[2] ?? '').padEnd(2, '0').slice(0, 2);
  return `${grouped},${fraction}`;
}

export function formatMoney(value) {
  const text = String(value ?? '0').trim();
  const [whole = '0', fraction = ''] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, '.');
  const decimals = fraction.replace(/0+$/u, '');
  return `$ ${grouped}${decimals ? `,${decimals}` : ''}`;
}

export function formatDateOnly(value) {
  if (!value) {
    return '—';
  }
  const match = DATE_PATTERN.exec(String(value));
  if (!match) {
    return String(value);
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatOfficeLabel(office) {
  if (!office) {
    return '';
  }
  return [office.codigo, office.nombre, office.ciudad].filter(Boolean).join(' · ');
}

export function formatDateTime(value) {
  return formatBogotaDateTime(value);
}

export function isExactCodeMatch(itemCode, query) {
  return (
    normalizeCatalogCode(itemCode).toLowerCase() === normalizeCatalogCode(query).toLowerCase()
  );
}

export const CASE_STATUS_LABELS = {
  abierto: 'Abierto',
  cerrado: 'Cerrado',
  cancelado: 'Cancelado',
};
