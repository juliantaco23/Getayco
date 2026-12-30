export function normalizeCatalogCode(value) {
  return String(value ?? '')
    .trim()
    .replace(/,/gu, '.');
}

export function isDecimalText(value) {
  return /^\d{1,12}(\.\d{1,3})?$/u.test(String(value ?? '').trim());
}
