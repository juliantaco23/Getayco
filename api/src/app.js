import express from 'express';
import { env } from './config/env.js';
import { checkDatabase as defaultCheckDatabase } from './db/health-check.js';
import { getStorage as defaultStorageProvider } from './storage/index.js';
import { errorHandler, notFoundHandler } from './lib/error-handler.js';
import { attachAuth } from './modules/auth/auth.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import userRoutes from './modules/users/user.routes.js';
import workerRoutes from './modules/workers/worker.routes.js';
import catalogRoutes from './modules/catalog/catalog.routes.js';
import contractRoutes from './modules/contracts/contract.routes.js';
import officeRoutes from './modules/offices/office.routes.js';
import caseRoutes from './modules/cases/case.routes.js';
import workSessionRoutes from './modules/work-sessions/work-session.routes.js';

export function createApp({
  checkDatabase = defaultCheckDatabase,
  storageProvider = defaultStorageProvider,
} = {}) {
  const app = express();

  app.locals.storageProvider = storageProvider;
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
  app.use('/api/catalog-items', catalogRoutes);
  app.use('/api/contracts', contractRoutes);
  app.use('/api/offices', officeRoutes);
  app.use('/api/cases', caseRoutes);
  app.use('/api/work-sessions', workSessionRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
