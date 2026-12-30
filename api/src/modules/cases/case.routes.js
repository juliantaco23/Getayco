import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as caseController from './case.controller.js';

const router = Router();

router.use(requireAuth);
router.get('/', caseController.list);
router.get('/:id', caseController.detail);
router.post('/', requireRole('admin', 'gerente'), caseController.create);
router.patch('/:id', requireRole('admin', 'gerente'), caseController.update);
router.delete('/:id', requireRole('admin', 'gerente'), caseController.remove);

export default router;
