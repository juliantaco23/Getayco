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
import {
  ACTIVITY_A,
  ACTIVITY_INACTIVE,
  makeCase,
} from '../test/helpers/fixtures.js';

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Detalle del caso', () => {
  it('muestra únicamente los datos reales actuales del caso', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    const detail = makeCase({
      fecha_cierre: '2026-12-20',
      fecha_cierre_gestora: '2026-12-21',
      actividades: [ACTIVITY_A, ACTIVITY_INACTIVE],
      trabajadores: [
        { id: 10, nombre: 'Trabajador Uno', activo: true },
        { id: 12, nombre: 'Trabajador Inactivo', activo: false },
      ],
    });
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: detail });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({ sessions: [], totals: [] });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Caso ficticio' })).toBeInTheDocument();
    expect(screen.getByText('Caso CASO-2026-000050')).toBeInTheDocument();
    expect(screen.getByText('Obras civiles menores (obras_civiles_menores)')).toBeInTheDocument();
    expect(screen.getByText('menores')).toBeInTheDocument();
    expect(screen.getAllByText('Oficina Ficticia Norte').length).toBeGreaterThan(0);
    expect(screen.getByText('INM-001')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getByText('11/12/2026')).toBeInTheDocument();
    expect(screen.getByText('20/12/2026')).toBeInTheDocument();
    expect(screen.getByText('21/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Usuario #1')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Actividades (2)' })).toBeInTheDocument();
    expect(screen.getByText('Actividad ficticia A')).toBeInTheDocument();
    expect(screen.getByText('Actividad inactiva ficticia')).toBeInTheDocument();
    expect(screen.getByText('$ 1.250')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Trabajadores (2)' })).toBeInTheDocument();
    expect(screen.getByText('Trabajador Uno')).toBeInTheDocument();
    expect(screen.getByText('Trabajador Inactivo')).toBeInTheDocument();
    expect(screen.getAllByText('Inactivo').length).toBeGreaterThanOrEqual(2);

    expect((await screen.findAllByText('Sin sesiones enviadas.')).length).toBeGreaterThan(0);
    expect(
      screen.getByRole('heading', { name: 'Sesiones enviadas (0)' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText('Sin cantidades para totalizar.').length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Documento PNG' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Documento JPG' })).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute(
      'href',
      '/admin/casos/50/editar',
    );
    expect(screen.getByRole('link', { name: 'Volver a casos' })).toHaveAttribute(
      'href',
      '/admin/casos',
    );
  });

  it('muestra el estado de no encontrado y permite volver a la lista', async () => {
    window.history.pushState({}, '', '/admin/casos/999');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/999') {
        return apiError(404, 'NOT_FOUND', 'Caso no encontrado.');
      }
      if (method === 'GET' && url.startsWith('/api/cases?')) {
        return jsonResponse({ cases: [], total: 0, limit: 20, offset: 0 });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Caso no encontrado' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a casos' }));

    expect(await screen.findByRole('heading', { name: 'Casos' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/admin/casos');
  });

  it('muestra el error de carga y permite reintentar', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    let loads = 0;
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        loads += 1;
        if (loads === 1) {
          return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar el caso.');
        }
        return jsonResponse({ case: makeCase() });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({ sessions: [], totals: [] });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar el caso' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudo consultar el caso.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Caso ficticio' })).toBeInTheDocument();
  });

  it('elimina el caso y vuelve a la lista con aviso', async () => {
    window.history.pushState({}, '', '/admin/casos/50');
    let deleted = false;
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url === '/api/cases/50') {
        return jsonResponse({ case: makeCase() });
      }
      if (method === 'GET' && url === '/api/cases/50/sessions') {
        return jsonResponse({ sessions: [], totals: [] });
      }
      if (method === 'DELETE' && url === '/api/cases/50') {
        deleted = true;
        return emptyResponse();
      }
      if (method === 'GET' && url.startsWith('/api/cases?')) {
        return jsonResponse({
          cases: deleted ? [] : [makeCase()],
          total: deleted ? 0 : 1,
          limit: 20,
          offset: 0,
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Caso ficticio' });

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar caso' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar caso' }));

    expect(await screen.findByText('Caso eliminado: CASO-2026-000050.')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/admin/casos');
    });
    expect(await screen.findByRole('heading', { name: 'Casos' })).toBeInTheDocument();
    expect(callsTo(calls, 'DELETE', '/api/cases/50')).toHaveLength(1);
  });
});
