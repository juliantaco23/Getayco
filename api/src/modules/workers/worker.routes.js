import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as workerController from './worker.controller.js';

const router = Router();

router.use(requireAuth, requireRole('admin', 'gerente'));
router.get('/', workerController.list);
router.post('/', workerController.create);
router.patch('/:id', workerController.update);
router.post('/:id/reset-pin', workerController.resetPin);

export default router;
