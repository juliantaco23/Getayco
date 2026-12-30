const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EBML_SIGNATURE = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

function startsWith(buffer, signature) {
  return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

export function detectFileType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'photo', mime: 'image/jpeg' };
  }
  if (startsWith(buffer, PNG_SIGNATURE)) {
    return { kind: 'photo', mime: 'image/png' };
  }
  if (
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return { kind: 'photo', mime: 'image/webp' };
  }
  if (startsWith(buffer, EBML_SIGNATURE)) {
    const header = buffer.subarray(0, Math.min(buffer.length, 256));
    if (header.includes(Buffer.from('webm'))) {
      return { kind: 'audio', mime: 'audio/webm' };
    }
    return null;
  }
  if (buffer.toString('latin1', 4, 8) === 'ftyp') {
    return { kind: 'audio', mime: 'audio/mp4' };
  }

  return null;
}
