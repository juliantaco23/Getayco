import models from '../../models/index.js';
import { getStorage as defaultGetStorage } from '../../storage/index.js';
import { HttpError, notFound } from '../../lib/errors.js';

const { Case, File, WorkSession } = models;

function storageUnavailable() {
  return new HttpError(503, 'STORAGE_UNAVAILABLE', 'No fue posible acceder al archivo.');
}

export async function resolveFileAccess({
  caseId,
  sessionId,
  fileId,
  getStorage = defaultGetStorage,
  signedUrlSeconds = 300,
}) {
  const file = await File.findOne({
    where: { id: fileId, session_id: sessionId, subido: true },
    attributes: ['id', 'session_id', 'tipo', 'storage_key', 'mime', 'bytes'],
    include: [
      {
        model: WorkSession,
        as: 'session',
        attributes: ['id'],
        required: true,
        where: { case_id: caseId, estado: 'enviada' },
        include: [
          {
            model: Case,
            as: 'case',
            attributes: [],
            required: true,
            where: { deleted_at: null },
          },
        ],
      },
    ],
  });
  if (!file) {
    throw notFound('Archivo no encontrado.');
  }

  const storage = getStorage();
  if (storage.driver === 'local') {
    return { type: 'local', file, storage };
  }

  let url;
  try {
    url = await storage.signedReadUrl(file.storage_key, signedUrlSeconds);
  } catch {
    throw storageUnavailable();
  }
  if (!url) {
    throw storageUnavailable();
  }
  return { type: 'redirect', url };
}
