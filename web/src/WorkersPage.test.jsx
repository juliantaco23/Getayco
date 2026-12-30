import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  apiError,
  callsTo,
  emptyResponse,
  jsonResponse,
  mockApi,
} from '../test/helpers/apiMock.js';

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };

function setupWorkers(initialWorkers, { failFirstLoad = false } = {}) {
  window.history.pushState({}, '', '/admin/trabajadores');
  const workers = initialWorkers.map((worker) => ({ ...worker }));
  let nextId = Math.max(0, ...workers.map((worker) => worker.id)) + 1;
  let workerLoads = 0;

  const { calls } = mockApi(({ url, method, body }) => {
    if (method === 'GET' && url === '/api/auth/me') {
      return jsonResponse({ user: ADMIN });
    }
    if (method === 'GET' && url === '/api/workers') {
      workerLoads += 1;
      if (failFirstLoad && workerLoads === 1) {
        return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar la lista.');
      }
      return jsonResponse({ workers: workers.map((worker) => ({ ...worker })) });
    }
    if (method === 'POST' && url === '/api/workers') {
      if (workers.some((item) => item.nombre === body.nombre)) {
        return apiError(409, 'CONFLICT', 'Ya existe un trabajador con ese nombre.');
      }
      const worker = { id: nextId, nombre: body.nombre, activo: true };
      nextId += 1;
      workers.push(worker);
      return jsonResponse({ worker: { ...worker } }, { status: 201 });
    }
    const match = url.match(/^\/api\/workers\/(\d+)(\/reset-pin)?$/u);
    if (match) {
      const id = Number(match[1]);
      const worker = workers.find((item) => item.id === id);
      if (!worker) {
        return apiError(404, 'NOT_FOUND', 'Trabajador no encontrado.');
      }
      if (method === 'PATCH' && !match[2]) {
        if (body.nombre !== undefined) {
          worker.nombre = body.nombre;
        }
        if (body.activo !== undefined) {
          worker.activo = body.activo;
        }
        return jsonResponse({ worker: { ...worker } });
      }
      if (method === 'POST' && match[2]) {
        return emptyResponse();
      }
    }
    throw new Error(`Petición inesperada: ${method} ${url}`);
  });

  return { calls, workers };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Trabajadores', () => {
  it('muestra el error de carga y permite reintentar hasta llegar al estado vacío', async () => {
    setupWorkers([], { failFirstLoad: true });
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar los trabajadores' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudo consultar la lista.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByRole('heading', { name: 'Aún no hay trabajadores' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear trabajador' })).toBeInTheDocument();
  });

  it('valida y crea un trabajador con nombre y PIN confirmado', async () => {
    const { calls } = setupWorkers([]);
    render(<App />);
    await screen.findByRole('heading', { name: 'Aún no hay trabajadores' });

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo trabajador' }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo trabajador' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear trabajador' }));
    expect(await within(dialog).findByText('El nombre es obligatorio.')).toBeInTheDocument();
    expect(within(dialog).getByText('El PIN debe tener exactamente 4 dígitos.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^Nombre/), {
      target: { value: 'Persona Ficticia' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^PIN/), { target: { value: '12' } });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar PIN/), {
      target: { value: '12' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear trabajador' }));
    expect(await within(dialog).findByText('El PIN debe tener exactamente 4 dígitos.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/workers')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText(/^PIN/), { target: { value: '1234' } });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar PIN/), {
      target: { value: '1234' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear trabajador' }));

    expect(await screen.findByText('Trabajador creado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Persona Ficticia')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/workers')[0].body).toEqual({
      nombre: 'Persona Ficticia',
      pin: '1234',
    });
  });

  it('informa un nombre duplicado devuelto por la API sin cerrar el formulario', async () => {
    setupWorkers([{ id: 1, nombre: 'Persona Ficticia', activo: true }]);
    render(<App />);
    await screen.findByText('Persona Ficticia');

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo trabajador' }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo trabajador' });
    fireEvent.change(within(dialog).getByLabelText(/^Nombre/), {
      target: { value: 'Persona Ficticia' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^PIN/), { target: { value: '1234' } });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar PIN/), {
      target: { value: '1234' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear trabajador' }));

    expect(
      await within(dialog).findByText('Ya existe un trabajador con ese nombre.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nuevo trabajador' })).toBeInTheDocument();
  });

  it('edita el nombre, restablece el PIN y desactiva/reactiva con confirmación', async () => {
    const { calls } = setupWorkers([{ id: 1, nombre: 'Persona Ficticia', activo: true }]);
    render(<App />);
    await screen.findByText('Persona Ficticia');

    fireEvent.click(screen.getByRole('button', { name: 'Editar a Persona Ficticia' }));
    let dialog = screen.getByRole('dialog', { name: 'Editar trabajador' });
    fireEvent.change(within(dialog).getByLabelText(/^Nombre/), {
      target: { value: 'Persona Actualizada' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Trabajador actualizado.')).toBeInTheDocument();
    expect(screen.getByText('Persona Actualizada')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/workers/1')[0].body).toEqual({
      nombre: 'Persona Actualizada',
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Restablecer PIN de Persona Actualizada' }),
    );
    dialog = screen.getByRole('dialog', { name: 'Restablecer PIN' });
    fireEvent.change(within(dialog).getByLabelText(/^PIN nuevo/), {
      target: { value: '5678' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar PIN nuevo/), {
      target: { value: '5678' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restablecer PIN' }));
    expect(
      await screen.findByText(
        'PIN restablecido. Las sesiones activas del trabajador se cerraron.',
      ),
    ).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/workers/1/reset-pin')[0].body).toEqual({ pin: '5678' });

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar a Persona Actualizada' }));
    dialog = screen.getByRole('dialog', { name: 'Desactivar trabajador' });
    expect(within(dialog).getByText(/dejará de poder iniciar sesión/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/workers/1')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar a Persona Actualizada' }));
    dialog = screen.getByRole('dialog', { name: 'Desactivar trabajador' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText(/Trabajador desactivado/)).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/workers/1')[1].body).toEqual({ activo: false });
    expect(screen.getByText('Inactivo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reactivar a Persona Actualizada' }));
    dialog = screen.getByRole('dialog', { name: 'Reactivar trabajador' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Trabajador reactivado: Persona Actualizada.')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/workers/1')[2].body).toEqual({ activo: true });
    await waitFor(() => {
      expect(screen.getByText('Activo')).toBeInTheDocument();
    });
  });
});
