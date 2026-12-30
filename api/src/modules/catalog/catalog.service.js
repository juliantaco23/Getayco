import { Op } from 'sequelize';
import models from '../../models/index.js';
import { notFound, validationError } from '../../lib/errors.js';
import { containsLike, escapeLike } from '../../lib/search.js';
import { formatDecimal } from '../../lib/decimal.js';
import { normalizeCatalogCode, normalizeCatalogUnit } from '../../lib/catalog.js';
import { publicContract } from '../contracts/contract.service.js';

const { Case, CaseActivity, CatalogItem, Contract, WorkSession } = models;

const CONTRACT_ATTRIBUTES = ['id', 'clave', 'nombre', 'grupo_busqueda'];

function contractInclude() {
  return {
    model: Contract,
    as: 'contract',
    attributes: CONTRACT_ATTRIBUTES,
  };
}

export function publicCatalogItem(item) {
  const result = {
    id: item.id,
    contract_id: item.contract_id,
    codigo: item.codigo,
    categoria: item.categoria,
    descripcion: item.descripcion,
    unidad: item.unidad,
    precio: formatDecimal(item.precio, 3),
    activo: Boolean(item.activo),
  };
  if (item.contract) {
    result.contrato = publicContract(item.contract);
  }
  return result;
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

function searchCondition(q) {
  const codePattern = `${escapeLike(normalizeCatalogCode(q))}%`;
  const codeMatch = { codigo: { [Op.like]: codePattern } };
  if ([...q].length >= 4) {
    return {
      [Op.or]: [{ descripcion: { [Op.like]: containsLike(q) } }, codeMatch],
    };
  }
  return codeMatch;
}

export async function listCatalogItems({ q, contract_id, activo, limit, offset }) {
  const where = {};
  if (q !== undefined) {
    Object.assign(where, searchCondition(q));
  }
  if (contract_id !== undefined) {
    where.contract_id = contract_id;
  }
  if (activo !== undefined) {
    where.activo = activo;
  }

  const { rows, count } = await CatalogItem.findAndCountAll({
    where,
    include: [contractInclude()],
    order: [
      ['descripcion', 'ASC'],
      ['id', 'ASC'],
    ],
    limit,
    offset,
  });

  return {
    items: rows.map(publicCatalogItem),
    total: count,
    limit,
    offset,
  };
}

export async function searchCatalogItems({ contract_id, q }) {
  const contract = await findContractOrThrow(contract_id);
  const groupContracts = await Contract.findAll({
    where: { grupo_busqueda: contract.grupo_busqueda },
    attributes: ['id'],
  });
  const groupIds = groupContracts.map((item) => item.id);

  const rows = await CatalogItem.findAll({
    where: {
      contract_id: { [Op.in]: groupIds },
      activo: true,
      ...searchCondition(q),
    },
    include: [contractInclude()],
    order: [
      ['descripcion', 'ASC'],
      ['id', 'ASC'],
    ],
  });

  return { items: rows.map(publicCatalogItem) };
}

export async function createCatalogItem({
  contract_id,
  codigo,
  categoria,
  descripcion,
  unidad,
  precio,
  activo,
}) {
  await findContractOrThrow(contract_id);
  const item = await CatalogItem.create({
    contract_id,
    codigo: normalizeCatalogCode(codigo),
    categoria,
    descripcion,
    unidad: normalizeCatalogUnit(unidad),
    precio,
    activo: activo ?? true,
  });
  const loaded = await CatalogItem.findByPk(item.id, { include: [contractInclude()] });
  return publicCatalogItem(loaded);
}

async function ensureContractChangeAllowed({ itemId, newContract }) {
  const links = await CaseActivity.findAll({
    where: { catalog_item_id: itemId },
    include: [
      {
        model: Case,
        as: 'case',
        attributes: ['id'],
        include: [{ model: Contract, as: 'contract', attributes: ['grupo_busqueda'] }],
      },
    ],
  });
  for (const link of links) {
    if (link.case?.contract?.grupo_busqueda !== newContract.grupo_busqueda) {
      throw validationError({
        contract_id:
          'No se puede cambiar el contrato: el ítem está asociado a casos de otro grupo de búsqueda.',
      });
    }
  }

  const sessionLinks = await WorkSession.findAll({
    where: { catalog_item_id: itemId },
    attributes: ['id'],
    include: [
      {
        model: Case,
        as: 'case',
        attributes: ['id'],
        include: [{ model: Contract, as: 'contract', attributes: ['grupo_busqueda'] }],
      },
    ],
  });
  for (const link of sessionLinks) {
    if (link.case?.contract?.grupo_busqueda !== newContract.grupo_busqueda) {
      throw validationError({
        contract_id:
          'No se puede cambiar el contrato: el ítem está asociado a sesiones de otro grupo de búsqueda.',
      });
    }
  }
}

export async function updateCatalogItem({ targetId, changes }) {
  const item = await CatalogItem.findByPk(targetId);
  if (!item) {
    throw notFound('Ítem de catálogo no encontrado.');
  }

  const updates = { ...changes };
  if (updates.contract_id !== undefined && updates.contract_id !== item.contract_id) {
    const newContract = await findContractOrThrow(updates.contract_id);
    await ensureContractChangeAllowed({ itemId: item.id, newContract });
  }
  if (updates.codigo !== undefined) {
    updates.codigo = normalizeCatalogCode(updates.codigo);
  }
  if (updates.unidad !== undefined) {
    updates.unidad = normalizeCatalogUnit(updates.unidad);
  }

  await item.update(updates);
  const loaded = await CatalogItem.findByPk(item.id, { include: [contractInclude()] });
  return publicCatalogItem(loaded);
}
