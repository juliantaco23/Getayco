import { sequelize } from './sequelize.js';
import { cleanupExpiredDrafts } from '../modules/work-sessions/cleanup.service.js';

async function main() {
  const result = await cleanupExpiredDrafts();
  console.log(
    `Borradores vencidos eliminados: ${result.sessionsDeleted}; archivos eliminados: ${result.filesDeleted}; archivos con error de borrado: ${result.filesFailed}`,
  );
  if (result.filesFailed > 0) {
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error(`Error al limpiar borradores: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
