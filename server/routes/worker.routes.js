// routes/worker.routes.js
const express = require('express');
const router = express.Router();
const { check } = require('express-validator');
const workerController = require('../controllers/worker.controller');
const { validateFields } = require('../middlewares/validateFields');
const { validateAdminToken } = require('../middlewares/validateToken');

// Proteger todas las rutas
router.use(validateAdminToken);

// Rutas básicas CRUD
router.get('/', workerController.getAllWorkers);
router.get('/:id', workerController.getWorkerById);
router.post('/', [
  check('name', 'El nombre es requerido').not().isEmpty(),
  check('role', 'El rol es requerido').not().isEmpty(),
  check('phone', 'El teléfono es requerido').not().isEmpty(),
  check('documentType', 'El tipo de documento es requerido').not().isEmpty(),
  check('documentNumber', 'El número de documento es requerido').not().isEmpty(),
  validateFields
], workerController.createWorker);

router.put('/:id', [
  check('name', 'El nombre es requerido').not().isEmpty(),
  validateFields
], workerController.updateWorker);

router.delete('/:id', workerController.deleteWorker);

// Rutas adicionales
router.get('/:id/sessions', workerController.getWorkerSessions);
router.post('/:id/sessions', workerController.createSession);

module.exports = router;