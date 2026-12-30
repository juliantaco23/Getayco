import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { getStorage } from '../../storage/index.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import { assertWorkerCaseAccess } from '../work-sessions/work-session.access.js';
import { serializeFile } from '../work-sessions/work-session.serializer.js';
import { detectFileType } from './file-type.js';
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_PER_SESSION,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_SESSION,
} from './file-limits.js';

const { File, WorkSession } = models;

function validateUploadedContent({ buffer, tipo }) {
  if (!buffer || buffer.length === 0) {
    throw validationError({ archivo: 'El archivo está vacío.' });
  }
  const maxBytes = tipo === 'foto' ? MAX_PHOTO_BYTES : MAX_AUDIO_BYTES;
  if (buffer.length > maxBytes) {
    throw validationError({
      archivo:
        tipo === 'foto'
          ? 'La foto no puede superar 10 MB.'
          : 'El audio no puede superar 5 MB.',
    });
  }

  const detected = detectFileType(buffer);
  const expectedKind = tipo === 'foto' ? 'photo' : 'audio';
  if (!detected || detected.kind !== expectedKind) {
    throw validationError({
      archivo:
        tipo === 'foto'
          ? 'La foto debe ser un archivo JPEG, PNG o WebP válido.'
          : 'El audio debe ser un archivo WebM o MP4 válido.',
    });
  }
  return detected.mime;
}

export async function uploadFile({
  sessionId,
  workerId,
  idempotencyKey,
  tipo,
  buffer,
  storage = getStorage(),
}) {
  const mime = validateUploadedContent({ buffer, tipo });
  const storageKey = `sessions/${sessionId}/${idempotencyKey}`;
  let storedKey = null;

  try {
    return await sequelize.transaction(async (transaction) => {
      const session = await WorkSession.findOne({
        where: { id: sessionId, worker_id: workerId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!session) {
        throw notFound('Sesión no encontrada.');
      }
      if (session.estado !== 'borrador') {
        throw conflict('La sesión ya fue enviada.');
      }

      const existing = await File.findOne({
        where: { session_id: session.id, storage_key: storageKey },
        attributes: ['id', 'tipo', 'mime', 'bytes', 'subido'],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (existing) {
        if (
          existing.tipo !== tipo ||
          existing.mime !== mime ||
          existing.bytes !== buffer.length
        ) {
          throw conflict('La clave de idempotencia ya se usó para otro archivo.');
        }
        return { file: serializeFile(existing), created: false };
      }

      await assertWorkerCaseAccess({
        caseId: session.case_id,
        workerId,
        transaction,
      });

      if (tipo === 'foto') {
        const photoCount = await File.count({
          where: { session_id: session.id, tipo: 'foto' },
          transaction,
        });
        if (photoCount >= MAX_PHOTOS_PER_SESSION) {
          throw validationError({
            archivo: 'Una sesión no puede tener más de 10 fotos.',
          });
        }
      } else {
        if (!session.tiene_novedad) {
          throw validationError({
            archivo: 'La sesión no tiene novedad; no se permite subir audio.',
          });
        }
        const audioCount = await File.count({
          where: { session_id: session.id, tipo: 'audio' },
          transaction,
        });
        if (audioCount >= MAX_AUDIO_PER_SESSION) {
          throw validationError({
            archivo: 'Solo se permite un audio por sesión.',
          });
        }
      }

      await storage.put(storageKey, buffer, mime);
      storedKey = storageKey;

      const record = await File.create(
        {
          session_id: session.id,
          tipo,
          storage_key: storageKey,
          mime,
          bytes: buffer.length,
          subido: true,
        },
        { transaction },
      );
      return { file: serializeFile(record), created: true };
    });
  } catch (error) {
    if (storedKey) {
      await storage.remove(storedKey).catch(() => {});
    }
    throw error;
  }
}
