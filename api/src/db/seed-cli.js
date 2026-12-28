import { sequelize } from './sequelize.js';
import { importSeed } from './seed/importer.js';

async function main() {
  const result = await importSeed();
  console.log(
    `Datos iniciales importados: catálogo ${result.catalog.inserted} nuevos (${result.catalog.total} en total); oficinas ${result.offices.inserted} nuevas (${result.offices.total} en total).`,
  );
}

try {
  await main();
} catch (error) {
  console.error(`Error al importar datos iniciales: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
