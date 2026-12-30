import { Op } from 'sequelize';
import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { getStorage } from '../../storage/index.js';

const { File, WorkSession } = models;

export const DRAFT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export async function cleanupExpiredDrafts({ now = new Date(), storage = getStorage() } = {}) {
  const cutoff = new Date(now.getTime() - DRAFT_RETENTION_MS);

  const { ids, files } = await sequelize.transaction(async (transaction) => {
    const expired = await WorkSession.findAll({
      where: {
        estado: 'borrador',
        created_at: { [Op.lt]: cutoff },
      },
      attributes: ['id'],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const sessionIds = expired.map((session) => session.id);
    if (sessionIds.length === 0) {
      return { ids: [], files: [] };
    }

    const expiredFiles = await File.findAll({
      where: { session_id: { [Op.in]: sessionIds } },
      attributes: ['id', 'storage_key'],
      transaction,
    });
    await WorkSession.destroy({
      where: { id: { [Op.in]: sessionIds }, estado: 'borrador' },
      transaction,
    });
    return { ids: sessionIds, files: expiredFiles };
  });

  let filesFailed = 0;
  for (const file of files) {
    try {
      await storage.remove(file.storage_key);
    } catch {
      filesFailed += 1;
    }
  }

  return {
    sessionsDeleted: ids.length,
    filesDeleted: files.length - filesFailed,
    filesFailed,
  };
}
