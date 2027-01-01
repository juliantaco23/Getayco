import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as caseController from './case.controller.js';
import workSessionAdminRoutes from '../work-sessions/work-session.admin.routes.js';

const router = Router();

router.use(requireAuth);
router.use(
  '/:caseId/sessions',
  requireRole('admin', 'gerente'),
  workSessionAdminRoutes,
);
router.get('/', caseController.list);
router.get('/:id', caseController.detail);
router.post('/', requireRole('admin', 'gerente'), caseController.create);
router.patch('/:id', requireRole('admin', 'gerente'), caseController.update);
router.delete('/:id', requireRole('admin', 'gerente'), caseController.remove);

export default router;
