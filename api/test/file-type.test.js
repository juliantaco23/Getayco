import { describe, expect, it } from 'vitest';
import { detectFileType } from '../src/modules/files/file-type.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(20),
]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(20)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(8), Buffer.from('webm'), Buffer.alloc(20)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftyp'), Buffer.alloc(20)]);

describe('detección de tipo real de archivo', () => {
  it.each([
    ['JPEG', JPEG, { kind: 'photo', mime: 'image/jpeg' }],
    ['PNG', PNG, { kind: 'photo', mime: 'image/png' }],
    ['WebP', WEBP, { kind: 'photo', mime: 'image/webp' }],
    ['WebM', WEBM, { kind: 'audio', mime: 'audio/webm' }],
    ['MP4', MP4, { kind: 'audio', mime: 'audio/mp4' }],
  ])('reconoce %s por su firma', (_name, buffer, expected) => {
    expect(detectFileType(buffer)).toEqual(expected);
  });

  it('rechaza contenido desconocido o demasiado corto', () => {
    expect(detectFileType(Buffer.from('esto no es un archivo válido'))).toBeNull();
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });
});
