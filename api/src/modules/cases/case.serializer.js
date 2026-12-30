import { publicCatalogItem } from '../catalog/catalog.service.js';
import { publicContract } from '../contracts/contract.service.js';
import { publicOffice } from '../offices/office.service.js';

function sortedById(records) {
  return [...(records ?? [])].sort((left, right) => left.id - right.id);
}

export function serializeCaseForManager(record) {
  return {
    id: record.id,
    contract_id: record.contract_id,
    contrato: record.contract ? publicContract(record.contract) : null,
    codigo: record.codigo,
    nombre: record.nombre,
    lugar: record.lugar,
    office_id: record.office_id ?? null,
    oficina: record.office ? publicOffice(record.office) : null,
    ref_externa: record.ref_externa ?? null,
    fecha_solicitud: record.fecha_solicitud ?? null,
    fecha_limite: record.fecha_limite ?? null,
    fecha_cierre: record.fecha_cierre ?? null,
    fecha_cierre_gestora: record.fecha_cierre_gestora ?? null,
    estado: record.estado,
    created_by: record.created_by,
    actividades: sortedById(record.activities).map(publicCatalogItem),
    trabajadores: sortedById(record.workers).map((worker) => ({
      id: worker.id,
      nombre: worker.nombre,
      activo: Boolean(worker.activo),
    })),
  };
}

export function serializeCaseForWorker(record) {
  return {
    id: record.id,
    codigo: record.codigo,
    nombre: record.nombre,
    lugar: record.lugar,
    fecha_solicitud: record.fecha_solicitud ?? null,
    fecha_limite: record.fecha_limite ?? null,
    fecha_cierre: record.fecha_cierre ?? null,
    fecha_cierre_gestora: record.fecha_cierre_gestora ?? null,
    actividades: sortedById(record.activities).map((activity) => ({
      id: activity.id,
      descripcion: activity.descripcion,
      unidad: activity.unidad,
    })),
  };
}
