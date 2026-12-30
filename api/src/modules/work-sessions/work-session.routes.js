import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { upload as uploadFile } from '../files/file.controller.js';
import { uploadSingleFile } from '../files/file-upload.middleware.js';
import * as workSessionController from './work-session.controller.js';

const router = Router();

router.use(requireAuth, requireRole('trabajador'));
router.post('/', workSessionController.create);
router.post('/:id/files', uploadSingleFile, uploadFile);
router.post('/:id/submit', workSessionController.submit);

export default router;
