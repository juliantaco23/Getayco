import models from '../../models/index.js';
import { conflict, notFound } from '../../lib/errors.js';
import { hashSecret } from '../auth/password.js';
import { clearAccountAttempts, normalizeIdentifier } from '../auth/auth.attempts.js';
import { destroyWorkerSessions } from '../auth/session.service.js';

const { Worker } = models;

function publicWorker(worker) {
  return {
    id: worker.id,
    nombre: worker.nombre,
    activo: Boolean(worker.activo),
  };
}

export async function listWorkers() {
  const workers = await Worker.findAll({
    attributes: ['id', 'nombre', 'activo'],
    order: [['nombre', 'ASC']],
  });
  return workers.map(publicWorker);
}

export async function createWorker({ nombre, pin }) {
  const existing = await Worker.findOne({ where: { nombre } });
  if (existing) {
    throw conflict('Ya existe un trabajador con ese nombre.');
  }
  const pinHash = await hashSecret(pin);
  try {
    const worker = await Worker.create({ nombre, pin_hash: pinHash, activo: true });
    return publicWorker(worker);
  } catch (error) {
    if (error?.name === 'SequelizeUniqueConstraintError') {
      throw conflict('Ya existe un trabajador con ese nombre.');
    }
    throw error;
  }
}

export async function updateWorker({ targetId, nombre, activo }) {
  const worker = await Worker.findByPk(targetId);
  if (!worker) {
    throw notFound('Trabajador no encontrado.');
  }

  const previousName = worker.nombre;
  const changes = {};
  if (nombre !== undefined) {
    changes.nombre = nombre;
  }
  if (activo !== undefined) {
    changes.activo = activo;
  }

  try {
    await worker.update(changes);
  } catch (error) {
    if (error?.name === 'SequelizeUniqueConstraintError') {
      throw conflict('Ya existe un trabajador con ese nombre.');
    }
    throw error;
  }

  if (nombre !== undefined && normalizeIdentifier(previousName) !== normalizeIdentifier(nombre)) {
    await clearAccountAttempts('worker', normalizeIdentifier(previousName));
    await clearAccountAttempts('worker', normalizeIdentifier(nombre));
  }
  if (activo === false) {
    await destroyWorkerSessions(worker.id);
  }
  return publicWorker(worker);
}

export async function resetWorkerPin({ targetId, pin }) {
  const worker = await Worker.findByPk(targetId);
  if (!worker) {
    throw notFound('Trabajador no encontrado.');
  }
  const pinHash = await hashSecret(pin);
  await worker.update({ pin_hash: pinHash });
  await clearAccountAttempts('worker', normalizeIdentifier(worker.nombre));
  await destroyWorkerSessions(worker.id);
}

export { publicWorker };
