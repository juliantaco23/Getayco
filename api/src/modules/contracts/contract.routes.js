import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as contractController from './contract.controller.js';

const router = Router();

router.use(requireAuth, requireRole('admin', 'gerente'));
router.get('/', contractController.list);

export default router;
