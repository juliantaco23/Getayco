import { Op } from 'sequelize';
import models from '../../models/index.js';
import { containsLike } from '../../lib/search.js';

const { Office } = models;

export function publicOffice(office) {
  return {
    id: office.id,
    codigo: office.codigo,
    nombre: office.nombre,
    ciudad: office.ciudad ?? '',
  };
}

export async function listOffices({ q } = {}) {
  const where = {};
  if (q !== undefined) {
    const pattern = containsLike(q);
    where[Op.or] = [
      { codigo: { [Op.like]: pattern } },
      { nombre: { [Op.like]: pattern } },
      { ciudad: { [Op.like]: pattern } },
    ];
  }

  const offices = await Office.findAll({
    where,
    attributes: ['id', 'codigo', 'nombre', 'ciudad'],
    order: [
      ['codigo', 'ASC'],
      ['nombre', 'ASC'],
      ['ciudad', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  return offices.map(publicOffice);
}
