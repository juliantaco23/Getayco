export const CONTRACTS = [
  {
    id: 1,
    clave: 'obras_civiles_menores',
    nombre: 'Obras civiles menores',
    grupo_busqueda: 'menores',
  },
  {
    id: 2,
    clave: 'obras_civiles_mayores',
    nombre: 'Obras civiles mayores',
    grupo_busqueda: 'mayores',
  },
  {
    id: 3,
    clave: 'obras_electricas_menores',
    nombre: 'Obras eléctricas menores',
    grupo_busqueda: 'menores',
  },
  {
    id: 4,
    clave: 'cajeros',
    nombre: 'Cajeros',
    grupo_busqueda: 'cajeros',
  },
  {
    id: 5,
    clave: 'levantamiento',
    nombre: 'Levantamiento',
    grupo_busqueda: 'levantamiento',
  },
];

export const WORKERS = [
  { id: 10, nombre: 'Trabajador Uno', activo: true },
  { id: 11, nombre: 'Trabajador Dos', activo: true },
  { id: 12, nombre: 'Trabajador Inactivo', activo: false },
];

export const OFFICES = [
  {
    id: 20,
    codigo: 'OF-01',
    nombre: 'Oficina Ficticia Norte',
    ciudad: 'Ciudad Ficticia',
  },
  {
    id: 21,
    codigo: 'OF-02',
    nombre: 'Oficina Ficticia Sur',
    ciudad: 'Otra Ciudad Ficticia',
  },
];

export const ACTIVITY_A = {
  id: 101,
  contract_id: 1,
  codigo: '1.01',
  categoria: 'Categoría Ficticia A',
  descripcion: 'Actividad ficticia A',
  unidad: 'M²',
  precio: '1250.000',
  activo: true,
  contrato: CONTRACTS[0],
};

export const ACTIVITY_B = {
  id: 102,
  contract_id: 1,
  codigo: '1.02',
  categoria: 'Categoría Ficticia A',
  descripcion: 'Actividad ficticia B',
  unidad: 'UN',
  precio: '500.500',
  activo: true,
  contrato: CONTRACTS[0],
};

export const ACTIVITY_ELECTRIC = {
  id: 103,
  contract_id: 3,
  codigo: '2.01',
  categoria: 'Categoría Ficticia B',
  descripcion: 'Actividad eléctrica ficticia',
  unidad: 'UN',
  precio: '900.000',
  activo: true,
  contrato: CONTRACTS[2],
};

export const ACTIVITY_OTHER_GROUP = {
  id: 104,
  contract_id: 2,
  codigo: '3.01',
  categoria: 'Categoría Ficticia C',
  descripcion: 'Actividad de mayores ficticia',
  unidad: 'M³',
  precio: '2000.000',
  activo: true,
  contrato: CONTRACTS[1],
};

export const ACTIVITY_INACTIVE = {
  id: 105,
  contract_id: 1,
  codigo: '1.99',
  categoria: 'Categoría Ficticia A',
  descripcion: 'Actividad inactiva ficticia',
  unidad: 'UN',
  precio: '100.000',
  activo: false,
  contrato: CONTRACTS[0],
};

export function makeCase(overrides = {}) {
  return {
    id: 50,
    contract_id: 1,
    contrato: CONTRACTS[0],
    codigo: 'CASO-2026-000050',
    nombre: 'Caso ficticio',
    lugar: 'Oficina Ficticia Norte',
    office_id: 20,
    oficina: OFFICES[0],
    ref_externa: 'INM-001',
    fecha_solicitud: '2026-12-01',
    fecha_limite: '2026-12-11',
    fecha_cierre: null,
    fecha_cierre_gestora: null,
    estado: 'abierto',
    created_by: 1,
    actividades: [ACTIVITY_A],
    trabajadores: [{ id: 10, nombre: 'Trabajador Uno', activo: true }],
    ...overrides,
  };
}

export function makeCatalogItem(overrides = {}) {
  return {
    id: 201,
    contract_id: 1,
    codigo: '1.01',
    categoria: 'Categoría Ficticia A',
    descripcion: 'Actividad ficticia A',
    unidad: 'M²',
    precio: '1250.000',
    activo: true,
    contrato: CONTRACTS[0],
    ...overrides,
  };
}
