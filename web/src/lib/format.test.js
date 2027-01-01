import { describe, expect, it } from 'vitest';
import {
  formatBogotaDate,
  formatBogotaDateTime,
  formatQuantity,
} from './format.js';

describe('formato de fechas y cantidades', () => {
  it('usa America/Bogota antes y después de la medianoche', () => {
    expect(formatBogotaDate('2027-01-01T04:30:00.000Z')).toBe('31/12/2026');
    expect(formatBogotaDateTime('2027-01-01T04:30:00.000Z')).toBe('31/12/2026 23:30');
    expect(formatBogotaDate('2027-01-01T05:00:00.000Z')).toBe('01/01/2027');
    expect(formatBogotaDateTime('2027-01-01T05:00:00.000Z')).toBe('01/01/2027 00:00');
  });

  it('muestra cantidades con coma decimal y separador de miles', () => {
    expect(formatQuantity('2.50')).toBe('2,50');
    expect(formatQuantity('1234.5')).toBe('1.234,50');
    expect(formatQuantity('0')).toBe('0,00');
    expect(formatQuantity(null)).toBe('—');
  });
});
