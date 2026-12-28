import { sequelize } from './sequelize.js';

export async function checkDatabase() {
  await sequelize.query('SELECT 1');
}
