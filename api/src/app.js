import express from 'express';
import { checkDatabase as defaultCheckDatabase } from './db/health-check.js';

export function createApp({ checkDatabase = defaultCheckDatabase } = {}) {
  const app = express();

  app.disable('x-powered-by');

  app.get('/health', async (_request, response) => {
    try {
      await checkDatabase();
      response.status(200).json({ status: 'ok', database: 'up' });
    } catch {
      response.status(503).json({ status: 'error', database: 'down' });
    }
  });

  return app;
}
