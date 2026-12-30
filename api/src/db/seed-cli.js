import { sequelize } from './sequelize.js';
import { importSeed } from './seed/importer.js';

async function main() {
  const result = await importSeed();
  const files = [result.offices, ...result.catalogs];
  for (const entry of files) {
    console.log(
      `${entry.file}: insertados ${entry.inserted}, actualizados ${entry.updated}, desactivados ${entry.deactivated}`,
    );
  }
  for (const catalog of result.catalogs) {
    for (const warning of catalog.unknownUnits) {
      console.log(
        `Unidad desconocida en ${catalog.file}, fila ${warning.row}: ${warning.unidad} (se importó sin cambios).`,
      );
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(`Error al importar datos iniciales: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
