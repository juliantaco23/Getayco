import express from 'express';
import { env } from './config/env.js';
import { checkDatabase as defaultCheckDatabase } from './db/health-check.js';
import { errorHandler, notFoundHandler } from './lib/error-handler.js';
import { attachAuth } from './modules/auth/auth.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import userRoutes from './modules/users/user.routes.js';
import workerRoutes from './modules/workers/worker.routes.js';

export function createApp({ checkDatabase = defaultCheckDatabase } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', async (_request, response) => {
    try {
      await checkDatabase();
      response.status(200).json({ status: 'ok', database: 'up' });
    } catch {
      response.status(503).json({ status: 'error', database: 'down' });
    }
  });

  app.use('/api', attachAuth);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/workers', workerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
