import { z } from 'zod';

const DECIMAL_PATTERN = /^\d{1,12}(\.\d{1,3})?$/u;

export const decimalTextSchema = z
  .union([z.string(), z.number().finite()])
  .transform((value) => (typeof value === 'number' ? String(value) : value.trim()))
  .refine((value) => DECIMAL_PATTERN.test(value), {
    message: 'Debe ser un decimal no negativo de hasta 12 enteros y 3 decimales.',
  });

export function formatDecimal(value, decimals = 3) {
  const text = String(value ?? '0');
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(text);
  if (!match) {
    return String(value ?? '0');
  }
  const whole = match[1].replace(/^0+(?=\d)/u, '') || '0';
  const fraction = (match[2] ?? '').padEnd(decimals, '0').slice(0, decimals);
  return `${whole}.${fraction}`;
}
