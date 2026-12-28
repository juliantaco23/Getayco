import { Sequelize } from 'sequelize';
import { env } from '../config/env.js';

export function createSequelize() {
  return new Sequelize(env.DATABASE, env.DB_USER, env.DB_PASSWORD, {
    host: env.DB_HOST,
    port: env.DB_PORT,
    dialect: 'mysql',
    logging: false,
    timezone: '+00:00',
    dialectOptions: {
      charset: 'utf8mb4',
      ...(env.NODE_ENV !== 'production' ? { allowPublicKeyRetrieval: true } : {}),
    },
    define: {
      charset: 'utf8mb4',
      collate: 'utf8mb4_0900_ai_ci',
      underscored: true,
      freezeTableName: true,
      timestamps: false,
    },
    pool: {
      max: 5,
      min: 0,
      idle: 10000,
      acquire: 30000,
    },
  });
}

export const sequelize = createSequelize();
