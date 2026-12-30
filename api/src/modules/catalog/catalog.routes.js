import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as catalogController from './catalog.controller.js';

const router = Router();

router.use(requireAuth, requireRole('admin', 'gerente'));
router.get('/', catalogController.list);
router.get('/search', catalogController.search);
router.post('/', catalogController.create);
router.patch('/:id', catalogController.update);

export default router;
