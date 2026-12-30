export const CONTRACT_KEYS = [
  'obras_civiles_menores',
  'obras_civiles_mayores',
  'obras_electricas_menores',
  'cajeros',
  'levantamiento',
];

const UNIT_ALIASES = new Map([
  ['m2', 'M²'],
  ['m²', 'M²'],
  ['m3', 'M³'],
  ['m³', 'M³'],
  ['und', 'UN'],
  ['un', 'UN'],
  ['gl', 'GL'],
  ['kg', 'KG'],
  ['ml', 'ML'],
  ['dia', 'DIA'],
  ['dias', 'DIA'],
  ['vj', 'VJ'],
]);

function catalogUnitKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '');
}

export function normalizeCatalogCode(value) {
  return String(value ?? '')
    .trim()
    .replace(/,/gu, '.');
}

export function normalizeCatalogUnit(value) {
  const raw = String(value ?? '').trim();
  if (raw === '') {
    return '';
  }
  return UNIT_ALIASES.get(catalogUnitKey(raw)) ?? raw;
}

export function isKnownCatalogUnit(value) {
  const raw = String(value ?? '').trim();
  if (raw === '') {
    return false;
  }
  return UNIT_ALIASES.has(catalogUnitKey(raw));
}

export function normalizeDescriptionForMatch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

export function catalogMatchKey({ codigo, descripcion, unidad }) {
  return [
    normalizeCatalogCode(codigo).toLowerCase(),
    normalizeDescriptionForMatch(descripcion),
    normalizeCatalogUnit(unidad),
  ].join('\u0000');
}

const PLAIN_PRICE = /^\d+$/u;
const COMMA_DECIMAL_PRICE = /^\d+,\d+$/u;
const THOUSANDS_DECIMAL_PRICE = /^\d{1,3}(?:\.\d{3})+,\d+$/u;
const THOUSANDS_INTEGER_PRICE = /^\d{1,3}(?:\.\d{3}){2,}$/u;

export function parseUnitPrice(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  let whole;
  let fraction = '';
  let hasFraction = false;

  if (PLAIN_PRICE.test(text)) {
    whole = text;
  } else if (COMMA_DECIMAL_PRICE.test(text)) {
    [whole, fraction] = text.split(',');
    hasFraction = true;
  } else if (THOUSANDS_DECIMAL_PRICE.test(text)) {
    const [integerPart, decimals] = text.split(',');
    whole = integerPart.replace(/\./gu, '');
    fraction = decimals;
    hasFraction = true;
  } else if (THOUSANDS_INTEGER_PRICE.test(text)) {
    whole = text.replace(/\./gu, '');
  } else {
    return null;
  }

  whole = whole.replace(/^0+(?=\d)/u, '');
  if (whole.length > 12) {
    return null;
  }

  if (hasFraction && fraction[0] >= '5') {
    whole = (BigInt(whole) + 1n).toString();
    if (whole.length > 12) {
      return null;
    }
  }

  return `${whole}.000`;
}
