import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  apiError,
  callsTo,
  jsonResponse,
  mockApi,
} from '../test/helpers/apiMock.js';
import {
  ACTIVITY_A,
  ACTIVITY_B,
  ACTIVITY_ELECTRIC,
  ACTIVITY_INACTIVE,
  ACTIVITY_OTHER_GROUP,
  CONTRACTS,
  OFFICES,
  WORKERS,
  makeCase,
} from '../test/helpers/fixtures.js';

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };

function handleBaseData(url, method) {
  if (method === 'GET' && url === '/api/auth/me') {
    return jsonResponse({ user: ADMIN });
  }
  if (method === 'GET' && url === '/api/contracts') {
    return jsonResponse({ contracts: CONTRACTS });
  }
  if (method === 'GET' && url === '/api/workers') {
    return jsonResponse({ workers: WORKERS });
  }
  if (method === 'GET' && (url === '/api/offices' || url.startsWith('/api/offices?'))) {
    return jsonResponse({ offices: OFFICES });
  }
  return null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Formulario de caso', () => {
  it('crea un caso con código generado, oficina vinculada, actividad exacta y trabajador', async () => {
    window.history.pushState({}, '', '/admin/casos/nuevo');
    let createdBody = null;
    let createdCase = null;
    const { calls } = mockApi(({ url, method, body }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items/search?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('q') === '1,01') {
          return jsonResponse({
            items: [
              {
                ...ACTIVITY_B,
                id: 102,
                codigo: '1.011',
                descripcion: 'Actividad prefijo ficticia',
              },
              {
                ...ACTIVITY_A,
                codigo: '1.01',
                descripcion: 'Actividad exacta ficticia',
              },
            ],
          });
        }
        return jsonResponse({ items: [] });
      }
      if (method === 'POST' && url === '/api/cases') {
        createdBody = body;
        createdCase = makeCase({
          id: 77,
          codigo: 'CASO-2026-000777',
          contract_id: body.contract_id,
          contrato: CONTRACTS.find((contract) => contract.id === body.contract_id),
          nombre: body.nombre,
          lugar: body.lugar,
          office_id: body.office_id,
          oficina: OFFICES.find((office) => office.id === body.office_id) ?? null,
          ref_externa: body.ref_externa,
          fecha_solicitud: body.fecha_solicitud,
          fecha_limite: '2026-12-11',
          fecha_cierre: body.fecha_cierre,
          fecha_cierre_gestora: body.fecha_cierre_gestora,
          estado: body.estado,
          actividades: [ACTIVITY_A],
          trabajadores: [{ id: 10, nombre: 'Trabajador Uno', activo: true }],
        });
        return jsonResponse({ case: createdCase }, { status: 201 });
      }
      if (method === 'GET' && url === '/api/cases/77') {
        return jsonResponse({ case: createdCase });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByLabelText(/^Contrato/);

    expect(screen.getByLabelText('Generar código automáticamente')).toBeChecked();
    expect(screen.getByLabelText('Buscar actividades')).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^Contrato/), { target: { value: '1' } });
    expect(screen.getByLabelText('Buscar actividades')).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Buscar actividades'), {
      target: { value: '1,01' },
    });

    const results = await screen.findByRole('list', { name: 'Resultados de actividades' });
    const resultItems = within(results).getAllByRole('listitem');
    expect(resultItems).toHaveLength(2);
    expect(resultItems[0]).toHaveTextContent('1.01');
    expect(resultItems[0]).toHaveTextContent('Actividad exacta ficticia');
    expect(resultItems[0]).toHaveTextContent('Coincidencia exacta');
    expect(resultItems[1]).toHaveTextContent('1.011');
    expect(resultItems[1]).toHaveTextContent('Actividad prefijo ficticia');
    expect(
      callsTo(calls, 'GET', '/api/catalog-items/search?contract_id=1&q=1%2C01'),
    ).toHaveLength(1);

    fireEvent.click(
      within(resultItems[0]).getByRole('button', { name: /Agregar actividad 1\.01/ }),
    );
    const selectedList = screen.getByRole('list', { name: 'Actividades seleccionadas' });
    expect(within(selectedList).getByText('Actividad exacta ficticia')).toBeInTheDocument();
    expect(
      within(resultItems[0]).getByRole('button', { name: 'Actividad 1.01 ya agregada' }),
    ).toBeDisabled();
    expect(within(selectedList).getAllByRole('listitem')).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(/^Nombre/), {
      target: { value: 'Caso de prueba' },
    });
    fireEvent.change(screen.getByLabelText(/^Lugar/), {
      target: { value: 'Oficina Ficticia' },
    });
    const officeSuggestion = await screen.findByRole('button', {
      name: /Oficina Ficticia Norte/,
    });
    fireEvent.click(officeSuggestion);
    expect(screen.getByLabelText(/^Lugar/)).toHaveValue(
      'OF-01 · Oficina Ficticia Norte · Ciudad Ficticia',
    );
    expect(screen.getByText(/Oficina vinculada/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Lugar/), {
      target: { value: 'Lugar escrito a mano' },
    });
    expect(screen.queryByText(/Oficina vinculada/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Lugar/)).toHaveValue('Lugar escrito a mano');

    const officeSuggestionAgain = await screen.findByRole('button', {
      name: /Oficina Ficticia Norte/,
    });
    fireEvent.click(officeSuggestionAgain);
    expect(screen.getByText(/Oficina vinculada/)).toBeInTheDocument();

    const workerCheckbox = screen.getByLabelText(/Trabajador Uno/);
    fireEvent.click(workerCheckbox);
    expect(workerCheckbox).toBeChecked();
    expect(screen.getByLabelText(/Trabajador Inactivo/)).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Referencia externa/), {
      target: { value: 'INM-123' },
    });
    fireEvent.change(screen.getByLabelText('Fecha de solicitud'), {
      target: { value: '2026-12-01' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Crear caso' }));

    expect(await screen.findByText('Caso creado.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Caso de prueba' })).toBeInTheDocument();
    expect(createdBody).toEqual({
      contract_id: 1,
      nombre: 'Caso de prueba',
      lugar: 'OF-01 · Oficina Ficticia Norte · Ciudad Ficticia',
      office_id: 20,
      ref_externa: 'INM-123',
      fecha_solicitud: '2026-12-01',
      fecha_cierre: null,
      fecha_cierre_gestora: null,
      estado: 'abierto',
      actividades: [101],
      trabajadores: [10],
    });
    expect(createdBody).not.toHaveProperty('codigo');
    expect(createdBody).not.toHaveProperty('fecha_limite');
    expect(callsTo(calls, 'POST', '/api/cases')).toHaveLength(1);
  });

  it('valida localmente y muestra errores de campos y conflicto devueltos por la API', async () => {
    window.history.pushState({}, '', '/admin/casos/nuevo');
    let postCount = 0;
    const { calls } = mockApi(({ url, method }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items/search?')) {
        return jsonResponse({ items: [ACTIVITY_A] });
      }
      if (method === 'POST' && url === '/api/cases') {
        postCount += 1;
        if (postCount === 1) {
          return apiError(400, 'VALIDATION_ERROR', 'Datos inválidos.', {
            fields: {
              codigo: 'Ese código ya está reservado.',
              actividades: 'La actividad ya no pertenece al grupo.',
            },
          });
        }
        return apiError(409, 'CONFLICT', 'Ya existe un caso con ese código.');
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByLabelText(/^Contrato/);

    fireEvent.click(screen.getByRole('button', { name: 'Crear caso' }));

    expect(await screen.findByText('Selecciona un contrato.')).toBeInTheDocument();
    expect(screen.getByText('El nombre es obligatorio.')).toBeInTheDocument();
    expect(screen.getByText('El lugar es obligatorio.')).toBeInTheDocument();
    expect(screen.getByText('Selecciona al menos una actividad.')).toBeInTheDocument();
    expect(screen.getByText('Selecciona al menos un trabajador.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/cases')).toHaveLength(0);

    fireEvent.click(screen.getByLabelText('Generar código automáticamente'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear caso' }));
    expect(await screen.findByText('El código es obligatorio.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Contrato/), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/^Código manual/), {
      target: { value: 'MAN-001' },
    });
    fireEvent.change(screen.getByLabelText(/^Nombre/), {
      target: { value: 'Caso manual' },
    });
    fireEvent.change(screen.getByLabelText(/^Lugar/), {
      target: { value: 'Lugar ficticio' },
    });
    fireEvent.change(screen.getByLabelText('Buscar actividades'), {
      target: { value: '1' },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /Agregar actividad 1\.01/ }),
    );
    fireEvent.click(screen.getByLabelText(/Trabajador Uno/));

    fireEvent.click(screen.getByRole('button', { name: 'Crear caso' }));

    expect(await screen.findByText('Ese código ya está reservado.')).toBeInTheDocument();
    expect(
      screen.getByText('La actividad ya no pertenece al grupo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nuevo caso' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Crear caso' }));
    expect(await screen.findByText('Ya existe un caso con ese código.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/cases')).toHaveLength(2);
    expect(callsTo(calls, 'POST', '/api/cases')[0].body.codigo).toBe('MAN-001');
  });

  it('advierte al cambiar contrato, conserva al cancelar y quita solo las incompatibles al confirmar', async () => {
    window.history.pushState({}, '', '/admin/casos/50/editar');
    let patchBody = null;
    const initialCase = makeCase({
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
      actividades: [
        ACTIVITY_A,
        ACTIVITY_ELECTRIC,
        ACTIVITY_INACTIVE,
        ACTIVITY_OTHER_GROUP,
      ],
      trabajadores: [
        { id: 10, nombre: 'Trabajador Uno', activo: true },
        { id: 12, nombre: 'Trabajador Inactivo', activo: false },
      ],
    });
    let currentCase = initialCase;
    const allActivities = [
      ACTIVITY_A,
      ACTIVITY_ELECTRIC,
      ACTIVITY_INACTIVE,
      ACTIVITY_OTHER_GROUP,
    ];
    const { calls } = mockApi(({ url, method, body }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: currentCase });
      }
      if (method === 'PATCH' && url === '/api/cases/50') {
        patchBody = body;
        currentCase = {
          ...currentCase,
          ...body,
          contrato: CONTRACTS.find((contract) => contract.id === body.contract_id),
          oficina: OFFICES.find((office) => office.id === body.office_id) ?? null,
          actividades: body.actividades.map((id) =>
            allActivities.find((activity) => activity.id === id),
          ),
          trabajadores: WORKERS.filter((worker) =>
            body.trabajadores.includes(worker.id),
          ).map((worker) => ({
            id: worker.id,
            nombre: worker.nombre,
            activo: worker.activo,
          })),
        };
        return jsonResponse({ case: currentCase });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByLabelText(/^Contrato/);

    expect(screen.getByRole('heading', { name: 'Editar caso' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Código/)).toHaveValue('CASO-2026-000050');
    expect(screen.getByText('Inactiva')).toBeInTheDocument();
    expect(screen.getByLabelText(/Trabajador Inactivo/)).toBeChecked();
    expect(screen.getByText('Actividades seleccionadas (4)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Contrato/), { target: { value: '2' } });
    let dialog = await screen.findByRole('dialog', { name: 'Cambiar contrato del caso' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(3);
    expect(within(dialog).getByText('1.01')).toBeInTheDocument();
    expect(within(dialog).getByText('2.01')).toBeInTheDocument();
    expect(within(dialog).getByText('1.99')).toBeInTheDocument();
    expect(within(dialog).queryByText('3.01')).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText(/^Contrato/)).toHaveValue('1');
    expect(screen.getByText('Actividades seleccionadas (4)')).toBeInTheDocument();
    expect(screen.getByText('Actividad inactiva ficticia')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Contrato/), { target: { value: '2' } });
    dialog = await screen.findByRole('dialog', { name: 'Cambiar contrato del caso' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Quitar actividades y cambiar contrato' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText(/^Contrato/)).toHaveValue('2');
    expect(screen.getByText('Actividades seleccionadas (1)')).toBeInTheDocument();
    expect(screen.getByText('Actividad de mayores ficticia')).toBeInTheDocument();
    expect(screen.queryByText('Actividad ficticia A')).not.toBeInTheDocument();
    expect(screen.queryByText('Actividad eléctrica ficticia')).not.toBeInTheDocument();
    expect(screen.queryByText('Actividad inactiva ficticia')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Trabajador Inactivo/)).toBeChecked();

    fireEvent.change(screen.getByLabelText(/^Nombre/), {
      target: { value: 'Caso actualizado' },
    });
    fireEvent.change(screen.getByLabelText(/Referencia externa/), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Fecha límite'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Caso actualizado.')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Caso actualizado' }),
    ).toBeInTheDocument();
    expect(patchBody).toEqual({
      contract_id: 2,
      codigo: 'CASO-2026-000050',
      nombre: 'Caso actualizado',
      lugar: 'Oficina Ficticia Norte',
      office_id: 20,
      ref_externa: null,
      fecha_solicitud: '2026-12-01',
      fecha_limite: null,
      fecha_cierre: null,
      fecha_cierre_gestora: null,
      estado: 'abierto',
      actividades: [104],
      trabajadores: [10, 12],
    });
    expect(callsTo(calls, 'PATCH', '/api/cases/50')).toHaveLength(1);
  });

  it('advierte antes de salir con cambios sin guardar y permite cancelar o salir', async () => {
    window.history.pushState({}, '', '/admin/casos/nuevo');
    mockApi(({ url, method }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByLabelText(/^Contrato/);

    fireEvent.change(screen.getByLabelText(/^Nombre/), {
      target: { value: 'Cambio sin guardar' },
    });

    const catalogLinks = screen.getAllByRole('link', { name: 'Catálogo' });
    fireEvent.click(catalogLinks[0]);

    let dialog = await screen.findByRole('dialog', { name: 'Cambios sin guardar' });
    expect(window.location.pathname).toBe('/admin/casos/nuevo');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/admin/casos/nuevo');

    fireEvent.click(catalogLinks[0]);
    dialog = await screen.findByRole('dialog', { name: 'Cambios sin guardar' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salir sin guardar' }));

    expect(await screen.findByRole('heading', { name: 'Catálogo' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/admin/catalogo');
  });

  it('muestra el error de carga inicial y permite reintentar', async () => {
    window.history.pushState({}, '', '/admin/casos/nuevo');
    let contractLoads = 0;
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/contracts') {
        contractLoads += 1;
        if (contractLoads === 1) {
          return apiError(500, 'INTERNAL_ERROR', 'No se pudieron cargar los contratos.');
        }
      }
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos preparar el formulario' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudieron cargar los contratos.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText(/^Contrato/)).toBeInTheDocument();
  });

  it('ignora respuestas viejas al buscar actividades', async () => {
    window.history.pushState({}, '', '/admin/casos/nuevo');
    const pending = new Map();
    mockApi(({ url, method }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items/search?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        return new Promise((resolve) => {
          pending.set(params.get('q'), resolve);
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByLabelText(/^Contrato/);
    fireEvent.change(screen.getByLabelText(/^Contrato/), { target: { value: '1' } });

    const input = screen.getByLabelText('Buscar actividades');
    fireEvent.change(input, { target: { value: '1' } });
    await waitFor(() => {
      expect(pending.has('1')).toBe(true);
    });
    fireEvent.change(input, { target: { value: '12' } });
    await waitFor(() => {
      expect(pending.has('12')).toBe(true);
    });

    await act(async () => {
      pending.get('12')(
        jsonResponse({
          items: [
            {
              ...ACTIVITY_A,
              id: 120,
              codigo: '12',
              descripcion: 'Actividad reciente ficticia',
            },
          ],
        }),
      );
    });
    expect(await screen.findByText('Actividad reciente ficticia')).toBeInTheDocument();

    await act(async () => {
      pending.get('1')(
        jsonResponse({
          items: [
            {
              ...ACTIVITY_A,
              id: 110,
              codigo: '1',
              descripcion: 'Actividad vieja ficticia',
            },
          ],
        }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByText('Actividad vieja ficticia')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Actividad reciente ficticia')).toBeInTheDocument();
  });
});
