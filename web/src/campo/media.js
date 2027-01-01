export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 120;
export const MAX_PHOTO_DIMENSION = 1600;
export const PHOTO_JPEG_QUALITY = 0.82;

const AUDIO_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

export function newUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createPreviewUrl(blob) {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  return '';
}

export function revokePreviewUrl(url) {
  if (
    url &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function' &&
    url.startsWith('blob:')
  ) {
    URL.revokeObjectURL(url);
  }
}

export function pickAudioMimeType(Recorder = globalThis.MediaRecorder) {
  if (typeof Recorder === 'undefined') {
    return '';
  }
  if (typeof Recorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of AUDIO_MIME_CANDIDATES) {
    if (Recorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('No pudimos leer la imagen. Usa una foto JPG, PNG o WebP.'));
    image.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

export async function compressImageFile(
  file,
  { maxDimension = MAX_PHOTO_DIMENSION, quality = PHOTO_JPEG_QUALITY } = {},
) {
  if (!file) {
    throw new Error('No se seleccionó ninguna foto.');
  }
  const isImage =
    (typeof file.type === 'string' && file.type.startsWith('image/')) ||
    /\.(jpe?g|png|webp)$/iu.test(file.name ?? '');
  if (!isImage) {
    throw new Error('El archivo debe ser una foto.');
  }
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new Error('Este navegador no permite procesar fotos.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const originalWidth = image.naturalWidth || image.width;
    const originalHeight = image.naturalHeight || image.height;
    if (!originalWidth || !originalHeight) {
      throw new Error('La foto no tiene un tamaño válido.');
    }
    const scale = Math.min(1, maxDimension / Math.max(originalWidth, originalHeight));
    const width = Math.max(1, Math.round(originalWidth * scale));
    const height = Math.max(1, Math.round(originalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('No pudimos procesar la imagen.');
    }
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (!blob || blob.size === 0) {
      throw new Error('No pudimos comprimir la imagen.');
    }
    return {
      blob,
      previewUrl: createPreviewUrl(blob),
      width,
      height,
    };
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
