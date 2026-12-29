import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import * as userController from './user.controller.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));
router.get('/', userController.list);
router.post('/', userController.create);
router.patch('/:id', userController.update);
router.post('/:id/reset-password', userController.resetPassword);

export default router;
