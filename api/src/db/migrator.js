import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SequelizeStorage, Umzug } from 'umzug';
import { sequelize } from './sequelize.js';

const migrationsDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export function createMigrator({ database = sequelize, directory = migrationsDirectory } = {}) {
  return new Umzug({
    migrations: {
      glob: ['*.js', { cwd: directory }],
      resolve: ({ name, path: migrationPath }) => ({
        name,
        up: async () => {
          const migration = await import(pathToFileURL(migrationPath).href);
          return migration.up({ context: database.getQueryInterface() });
        },
        down: async () => {
          const migration = await import(pathToFileURL(migrationPath).href);
          return migration.down({ context: database.getQueryInterface() });
        },
      }),
    },
    context: database.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize: database }),
  });
}

export async function migrateUp(options) {
  return createMigrator(options).up();
}

export async function migrateDown(options) {
  return createMigrator(options).down();
}

export async function migrateDownAll(options) {
  return createMigrator(options).down({ to: 0 });
}
