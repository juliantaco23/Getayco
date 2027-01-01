import { pipeline } from 'node:stream/promises';
import { parseId } from '../../lib/validation.js';
import { HttpError, notFound } from '../../lib/errors.js';
import { resolveFileAccess } from './file-access.service.js';

function invalidRange(response, size) {
  response.status(416).set('Content-Range', `bytes */${size}`).end();
}

export function parseByteRange(header, size) {
  if (!header) {
    return null;
  }
  const match = /^bytes=(\d*)-(\d*)$/u.exec(header.trim());
  if (!match || size <= 0 || (match[1] === '' && match[2] === '')) {
    return { invalid: true };
  }

  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return { invalid: true };
    }
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Number(match[2]);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start >= size ||
      start > end
    ) {
      return { invalid: true };
    }
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

export async function content(request, response) {
  const caseId = parseId(request.params.caseId);
  const sessionId = parseId(request.params.sessionId);
  const fileId = parseId(request.params.fileId);
  const access = await resolveFileAccess({
    caseId,
    sessionId,
    fileId,
    getStorage: request.app.locals.storageProvider,
  });

  if (access.type === 'redirect') {
    response
      .status(302)
      .set({
        Location: access.url,
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
      })
      .end();
    return;
  }

  const { file, storage } = access;
  const range = parseByteRange(request.headers.range, file.bytes);
  if (range?.invalid) {
    invalidRange(response, file.bytes);
    return;
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? file.bytes - 1;

  let stream;
  try {
    stream = await storage.readStream(file.storage_key, { start, end });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw notFound('Archivo no encontrado.');
    }
    throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'No fue posible acceder al archivo.');
  }

  response.status(range ? 206 : 200).set({
    'Content-Type': file.mime,
    'Content-Length': String(end - start + 1),
    'Content-Disposition': 'inline',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (range) {
    response.set('Content-Range', `bytes ${start}-${end}/${file.bytes}`);
  }

  try {
    await pipeline(stream, response);
  } catch {
    if (!response.headersSent) {
      throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'No fue posible acceder al archivo.');
    }
    response.destroy();
  }
}
