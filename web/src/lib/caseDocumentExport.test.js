import { describe, expect, it } from 'vitest';
import { buildDocumentExportOptions } from './caseDocumentExport.js';

describe('opciones de exportación del documento', () => {
  it('usa mayor resolución cuando el documento es corto', () => {
    expect(buildDocumentExportOptions({ scrollHeight: 2000 }, 'png')).toEqual({
      backgroundColor: '#ffffff',
      pixelRatio: 2,
    });
    expect(buildDocumentExportOptions({ scrollHeight: 2000 }, 'jpg')).toEqual({
      backgroundColor: '#ffffff',
      pixelRatio: 2,
      quality: 0.95,
    });
  });

  it('reduce la resolución en documentos con muchas filas para caber en el canvas', () => {
    expect(buildDocumentExportOptions({ scrollHeight: 12000 }, 'png')).toEqual({
      backgroundColor: '#ffffff',
      pixelRatio: 1,
    });
    const huge = buildDocumentExportOptions({ scrollHeight: 32768 }, 'png');
    expect(huge.pixelRatio).toBeCloseTo(0.5, 5);
  });
});
