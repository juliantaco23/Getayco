import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as officeController from './office.controller.js';

const router = Router();

router.use(requireAuth, requireRole('admin', 'gerente'));
router.get('/', officeController.list);

export default router;
