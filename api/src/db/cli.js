import { sequelize } from './sequelize.js';
import { createMigrator } from './migrator.js';

const action = process.argv[2];

async function main() {
  if (action !== 'up' && action !== 'down') {
    throw new Error('Uso: node src/db/cli.js <up|down>');
  }

  const umzug = createMigrator();
  const executed = action === 'up' ? await umzug.up() : await umzug.down();

  const verb = action === 'up' ? 'aplicadas' : 'revertidas';
  console.log(`Migraciones ${verb}: ${executed.length}`);
}

try {
  await main();
} catch (error) {
  console.error(`Error de migración: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
