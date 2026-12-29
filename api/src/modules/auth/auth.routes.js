import { Router } from 'express';
import { requireAuth, requireRole } from './auth.middleware.js';
import * as authController from './auth.controller.js';

const router = Router();

router.post('/login', authController.login);
router.post('/worker-login', authController.workerLogin);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.me);
router.post(
  '/change-password',
  requireAuth,
  requireRole('admin', 'gerente'),
  authController.changePassword,
);

export default router;
