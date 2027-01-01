import { toJpeg, toPng } from 'html-to-image';

const MAX_HIGH_DPI_HEIGHT = 8000;
const CANVAS_DIMENSION_LIMIT = 16384;

export function buildDocumentExportOptions(node, format) {
  const height = Number(node?.scrollHeight || node?.offsetHeight || 0);
  const preferredRatio = height > 0 && height <= MAX_HIGH_DPI_HEIGHT ? 2 : 1;
  const safeRatio =
    height > CANVAS_DIMENSION_LIMIT
      ? Math.max(CANVAS_DIMENSION_LIMIT / height, 0.1)
      : preferredRatio;
  return {
    backgroundColor: '#ffffff',
    pixelRatio: safeRatio,
    ...(format === 'jpg' ? { quality: 0.95 } : {}),
  };
}

export async function exportCaseDocument({ node, format, fileName }) {
  if (!node) {
    throw new Error('No hay un documento para exportar.');
  }
  if (format !== 'png' && format !== 'jpg') {
    throw new Error('El formato de documento no es válido.');
  }

  const options = buildDocumentExportOptions(node, format);
  const dataUrl =
    format === 'jpg' ? await toJpeg(node, options) : await toPng(node, options);

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return dataUrl;
}
