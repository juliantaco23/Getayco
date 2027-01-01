import { Router } from 'express';
import { content as fileContent } from '../files/file-access.controller.js';
import * as adminController from './work-session.admin.controller.js';

const router = Router({ mergeParams: true });

router.get('/', adminController.list);
router.patch('/:sessionId', adminController.correct);
router.post('/:sessionId/void', adminController.voidSession);
router.get('/:sessionId/files/:fileId/content', fileContent);

export default router;
