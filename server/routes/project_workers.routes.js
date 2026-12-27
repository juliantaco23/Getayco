const express = require('express');
const router = express.Router();
const { validateAdminToken } = require('../middlewares/validateToken');
const projectWorkersController = require('../controllers/project_workers.controller');

// Protect all routes
router.use(validateAdminToken);

// CRUD operations for project-worker assignments
router.get('/', projectWorkersController.getAllAssignments);
router.post('/', projectWorkersController.createAssignment);
router.delete('/:id', projectWorkersController.deleteAssignment);

// Get filtered assignments
router.get('/by-project/:projectId', projectWorkersController.getProjectWorkers);
router.get('/by-worker/:workerId', projectWorkersController.getWorkerProjects);

module.exports = router;