import models from '../../models/index.js';

const { Contract } = models;

export function publicContract(contract) {
  return {
    id: contract.id,
    clave: contract.clave,
    nombre: contract.nombre,
    grupo_busqueda: contract.grupo_busqueda,
  };
}

export async function listContracts() {
  const contracts = await Contract.findAll({
    attributes: ['id', 'clave', 'nombre', 'grupo_busqueda'],
    order: [['id', 'ASC']],
  });
  return contracts.map(publicContract);
}
