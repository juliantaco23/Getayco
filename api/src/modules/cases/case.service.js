import { randomInt } from 'node:crypto';
import { Op } from 'sequelize';
import { env } from '../../config/env.js';
import { sequelize } from '../../db/sequelize.js';
import models from '../../models/index.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import { containsLike } from '../../lib/search.js';
import { serializeCaseForManager, serializeCaseForWorker } from './case.serializer.js';

const { Case, CaseActivity, CaseWorker, CatalogItem, Contract, Worker, Office } = models;

const GENERATED_CODE_ATTEMPTS = 10;
const CONTRACT_ATTRIBUTES = ['id', 'clave', 'nombre', 'grupo_busqueda'];

function managerIncludes() {
  return [
    {
      model: Contract,
      as: 'contract',
      attributes: CONTRACT_ATTRIBUTES,
    },
    {
      model: Office,
      as: 'office',
      attributes: ['id', 'codigo', 'nombre', 'ciudad'],
    },
    {
      model: CatalogItem,
      as: 'activities',
      through: { attributes: [] },
      include: [
        {
          model: Contract,
          as: 'contract',
          attributes: CONTRACT_ATTRIBUTES,
        },
      ],
    },
    {
      model: Worker,
      as: 'workers',
      attributes: ['id', 'nombre', 'activo'],
      through: { attributes: [] },
    },
  ];
}

function workerIncludes(workerId) {
  return [
    {
      model: Worker,
      as: 'workers',
      attributes: [],
      where: { id: workerId },
      through: { attributes: [] },
    },
    {
      model: CatalogItem,
      as: 'activities',
      attributes: ['id', 'descripcion', 'unidad'],
      through: { attributes: [] },
    },
  ];
}

export function generateCaseCode({ now = new Date(), random = randomInt } = {}) {
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: env.APP_TIMEZONE,
    year: 'numeric',
  })
    .formatToParts(now)
    .find((part) => part.type === 'year').value;
  const sequence = String(random(0, 1_000_000)).padStart(6, '0');
  return `CASO-${year}-${sequence}`;
}

function addDaysToDateOnly(dateText, days) {
  const [year, month, day] = dateText.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

async function findContractOrThrow(contractId, transaction) {
  const contract = await Contract.findByPk(contractId, {
    attributes: CONTRACT_ATTRIBUTES,
    transaction,
  });
  if (!contract) {
    throw validationError({ contract_id: 'El contrato seleccionado no existe.' });
  }
  return contract;
}

async function ensureOfficeExists(officeId, transaction) {
  if (officeId === null || officeId === undefined) {
    return;
  }
  const office = await Office.findByPk(officeId, {
    attributes: ['id'],
    transaction,
  });
  if (!office) {
    throw validationError({ office_id: 'La oficina seleccionada no existe.' });
  }
}

async function ensureActivitiesAllowed({ ids, existingIds, transaction, grupoBusqueda }) {
  const items = await CatalogItem.findAll({
    where: { id: { [Op.in]: ids } },
    attributes: ['id', 'activo', 'contract_id'],
    include: [
      {
        model: Contract,
        as: 'contract',
        attributes: ['grupo_busqueda'],
      },
    ],
    transaction,
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) {
      throw validationError({ actividades: `La actividad ${id} no existe.` });
    }
    if (!existingIds.has(id) && !item.activo) {
      throw validationError({ actividades: `La actividad ${id} está inactiva.` });
    }
    if (item.contract?.grupo_busqueda !== grupoBusqueda) {
      throw validationError({
        actividades: `La actividad ${id} no pertenece al grupo de búsqueda del contrato del caso.`,
      });
    }
  }
}

async function ensureWorkersAllowed({ ids, existingIds, transaction }) {
  const workers = await Worker.findAll({
    where: { id: { [Op.in]: ids } },
    attributes: ['id', 'activo'],
    transaction,
  });
  const byId = new Map(workers.map((worker) => [worker.id, worker]));
  for (const id of ids) {
    const worker = byId.get(id);
    if (!worker) {
      throw validationError({ trabajadores: `El trabajador ${id} no existe.` });
    }
    if (!existingIds.has(id) && !worker.activo) {
      throw validationError({ trabajadores: `El trabajador ${id} está inactivo.` });
    }
  }
}

async function loadManagerCase(caseId, transaction) {
  const record = await Case.findByPk(caseId, {
    include: managerIncludes(),
    transaction,
  });
  if (!record) {
    throw notFound('Caso no encontrado.');
  }
  return record;
}

export async function listCases({ q, estado, limit, offset }) {
  const where = { deleted_at: null };
  if (estado !== undefined) {
    where.estado = estado;
  }
  if (q !== undefined) {
    const pattern = containsLike(q);
    where[Op.or] = [
      { codigo: { [Op.like]: pattern } },
      { nombre: { [Op.like]: pattern } },
      { ref_externa: { [Op.like]: pattern } },
    ];
  }

  const { rows, count } = await Case.findAndCountAll({
    where,
    include: managerIncludes(),
    distinct: true,
    order: [['id', 'DESC']],
    limit,
    offset,
  });

  return {
    cases: rows.map(serializeCaseForManager),
    total: count,
    limit,
    offset,
  };
}

export async function listWorkerCases({ workerId, q, estado, limit, offset }) {
  if (estado !== undefined && estado !== 'abierto') {
    return { cases: [], total: 0, limit, offset };
  }

  const where = { estado: 'abierto', deleted_at: null };
  if (q !== undefined) {
    const pattern = containsLike(q);
    where[Op.or] = [
      { codigo: { [Op.like]: pattern } },
      { nombre: { [Op.like]: pattern } },
    ];
  }

  const { rows, count } = await Case.findAndCountAll({
    where,
    include: workerIncludes(workerId),
    distinct: true,
    order: [['id', 'DESC']],
    limit,
    offset,
  });

  return {
    cases: rows.map(serializeCaseForWorker),
    total: count,
    limit,
    offset,
  };
}

export async function getCase({ caseId }) {
  const record = await Case.findByPk(caseId, {
    include: managerIncludes(),
  });
  if (!record || record.deleted_at) {
    throw notFound('Caso no encontrado.');
  }
  return serializeCaseForManager(record);
}

export async function getWorkerCase({ caseId, workerId }) {
  const record = await Case.findOne({
    where: { id: caseId, estado: 'abierto', deleted_at: null },
    include: workerIncludes(workerId),
  });
  if (!record) {
    throw notFound('Caso no encontrado.');
  }
  return serializeCaseForWorker(record);
}

export async function createCase({ input, actorId, generateCode = generateCaseCode }) {
  return sequelize.transaction(async (transaction) => {
    const contract = await findContractOrThrow(input.contract_id, transaction);
    await ensureOfficeExists(input.office_id, transaction);
    await ensureActivitiesAllowed({
      ids: input.actividades,
      existingIds: new Set(),
      transaction,
      grupoBusqueda: contract.grupo_busqueda,
    });
    await ensureWorkersAllowed({
      ids: input.trabajadores,
      existingIds: new Set(),
      transaction,
    });

    const fechaSolicitud = input.fecha_solicitud ?? null;
    let fechaLimite = input.fecha_limite;
    if (fechaLimite === undefined) {
      fechaLimite = fechaSolicitud ? addDaysToDateOnly(fechaSolicitud, 10) : null;
    }

    const fields = {
      contract_id: input.contract_id,
      nombre: input.nombre,
      lugar: input.lugar,
      office_id: input.office_id ?? null,
      ref_externa: input.ref_externa ?? null,
      fecha_solicitud: fechaSolicitud,
      fecha_limite: fechaLimite ?? null,
      fecha_cierre: input.fecha_cierre ?? null,
      fecha_cierre_gestora: input.fecha_cierre_gestora ?? null,
      estado: input.estado ?? 'abierto',
      created_by: actorId,
    };

    let created;
    if (input.codigo !== undefined) {
      const duplicate = await Case.findOne({
        where: { codigo: input.codigo },
        transaction,
      });
      if (duplicate) {
        throw conflict('Ya existe un caso con ese código.');
      }
      try {
        created = await Case.create({ ...fields, codigo: input.codigo }, { transaction });
      } catch (error) {
        if (error?.name === 'SequelizeUniqueConstraintError') {
          throw conflict('Ya existe un caso con ese código.');
        }
        throw error;
      }
    } else {
      for (let attempt = 0; attempt < GENERATED_CODE_ATTEMPTS && !created; attempt += 1) {
        const candidate = generateCode();
        const duplicate = await Case.findOne({
          where: { codigo: candidate },
          transaction,
        });
        if (duplicate) {
          continue;
        }
        try {
          created = await Case.create({ ...fields, codigo: candidate }, { transaction });
        } catch (error) {
          if (error?.name !== 'SequelizeUniqueConstraintError') {
            throw error;
          }
        }
      }
      if (!created) {
        throw conflict('No se pudo generar un código único para el caso.');
      }
    }

    await CaseActivity.bulkCreate(
      input.actividades.map((catalogItemId) => ({
        case_id: created.id,
        catalog_item_id: catalogItemId,
      })),
      { transaction },
    );
    await CaseWorker.bulkCreate(
      input.trabajadores.map((workerId) => ({
        case_id: created.id,
        worker_id: workerId,
      })),
      { transaction },
    );

    const record = await loadManagerCase(created.id, transaction);
    return serializeCaseForManager(record);
  });
}

export async function updateCase({ caseId, input }) {
  return sequelize.transaction(async (transaction) => {
    const existing = await Case.findByPk(caseId, { transaction });
    if (!existing || existing.deleted_at) {
      throw notFound('Caso no encontrado.');
    }

    const changes = {};
    if (input.nombre !== undefined) {
      changes.nombre = input.nombre;
    }
    if (input.lugar !== undefined) {
      changes.lugar = input.lugar;
    }
    if (input.ref_externa !== undefined) {
      changes.ref_externa = input.ref_externa;
    }
    if (input.fecha_solicitud !== undefined) {
      changes.fecha_solicitud = input.fecha_solicitud;
    }
    if (input.fecha_limite !== undefined) {
      changes.fecha_limite = input.fecha_limite;
    }
    if (input.fecha_cierre !== undefined) {
      changes.fecha_cierre = input.fecha_cierre;
    }
    if (input.fecha_cierre_gestora !== undefined) {
      changes.fecha_cierre_gestora = input.fecha_cierre_gestora;
    }
    if (input.estado !== undefined) {
      changes.estado = input.estado;
    }
    if (input.office_id !== undefined) {
      if (input.office_id !== null && input.office_id !== existing.office_id) {
        await ensureOfficeExists(input.office_id, transaction);
      }
      changes.office_id = input.office_id;
    }
    if (input.codigo !== undefined && input.codigo !== existing.codigo) {
      const duplicate = await Case.findOne({
        where: { codigo: input.codigo },
        transaction,
      });
      if (duplicate && duplicate.id !== existing.id) {
        throw conflict('Ya existe un caso con ese código.');
      }
      changes.codigo = input.codigo;
    }

    let contract = null;
    if (input.contract_id !== undefined) {
      contract = await findContractOrThrow(input.contract_id, transaction);
      changes.contract_id = input.contract_id;
    }

    if (input.actividades !== undefined) {
      if (contract === null) {
        contract = await findContractOrThrow(existing.contract_id, transaction);
      }
      const current = await CaseActivity.findAll({
        where: { case_id: caseId },
        attributes: ['catalog_item_id'],
        transaction,
      });
      const existingIds = new Set(current.map((row) => row.catalog_item_id));
      await ensureActivitiesAllowed({
        ids: input.actividades,
        existingIds,
        transaction,
        grupoBusqueda: contract.grupo_busqueda,
      });
    } else if (contract !== null) {
      const current = await CaseActivity.findAll({
        where: { case_id: caseId },
        attributes: ['catalog_item_id'],
        transaction,
      });
      const ids = current.map((row) => row.catalog_item_id);
      if (ids.length > 0) {
        await ensureActivitiesAllowed({
          ids,
          existingIds: new Set(ids),
          transaction,
          grupoBusqueda: contract.grupo_busqueda,
        });
      }
    }

    if (input.trabajadores !== undefined) {
      const current = await CaseWorker.findAll({
        where: { case_id: caseId },
        attributes: ['worker_id'],
        transaction,
      });
      const existingIds = new Set(current.map((row) => row.worker_id));
      await ensureWorkersAllowed({
        ids: input.trabajadores,
        existingIds,
        transaction,
      });
    }

    if (Object.keys(changes).length > 0) {
      try {
        await existing.update(changes, { transaction });
      } catch (error) {
        if (error?.name === 'SequelizeUniqueConstraintError') {
          throw conflict('Ya existe un caso con ese código.');
        }
        throw error;
      }
    }

    if (input.actividades !== undefined) {
      await CaseActivity.destroy({ where: { case_id: caseId }, transaction });
      await CaseActivity.bulkCreate(
        input.actividades.map((catalogItemId) => ({
          case_id: caseId,
          catalog_item_id: catalogItemId,
        })),
        { transaction },
      );
    }

    if (input.trabajadores !== undefined) {
      await CaseWorker.destroy({ where: { case_id: caseId }, transaction });
      await CaseWorker.bulkCreate(
        input.trabajadores.map((workerId) => ({
          case_id: caseId,
          worker_id: workerId,
        })),
        { transaction },
      );
    }

    const record = await loadManagerCase(caseId, transaction);
    return serializeCaseForManager(record);
  });
}

export async function deleteCase({ caseId }) {
  const existing = await Case.findByPk(caseId);
  if (!existing || existing.deleted_at) {
    throw notFound('Caso no encontrado.');
  }
  await existing.update({ deleted_at: new Date() });
}
