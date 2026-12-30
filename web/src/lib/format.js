import { normalizeCatalogCode } from './catalog.js';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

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
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  }).format(date);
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
