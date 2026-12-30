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
import { makeCase } from '../test/helpers/fixtures.js';

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Casos', () => {
  it('muestra el error de carga y permite reintentar hasta el estado vacío', async () => {
    window.history.pushState({}, '', '/admin/casos');
    let loads = 0;
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url.startsWith('/api/cases?')) {
        loads += 1;
        if (loads === 1) {
          return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar la lista.');
        }
        return jsonResponse({ cases: [], total: 0, limit: 20, offset: 0 });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar los casos' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudo consultar la lista.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { name: 'Aún no hay casos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear caso' })).toBeInTheDocument();
  });

  it('sincroniza filtros con la URL, pagina en el servidor y distingue el vacío por filtros', async () => {
    window.history.pushState({}, '', '/admin/casos');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url.startsWith('/api/cases?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        const q = params.get('q');
        const offset = Number(params.get('offset'));
        if (q === 'sin-resultados') {
          return jsonResponse({ cases: [], total: 0, limit: 20, offset });
        }
        if (offset === 20) {
          return jsonResponse({
            cases: [
              makeCase({ id: 30, codigo: 'CASO-030', nombre: 'Caso de la página dos' }),
            ],
            total: 45,
            limit: 20,
            offset,
          });
        }
        return jsonResponse({
          cases: [
            makeCase({ id: 50, codigo: 'CASO-001', nombre: 'Caso ficticio' }),
            makeCase({ id: 49, codigo: 'CASO-002', nombre: 'Caso ficticio dos' }),
          ],
          total: 45,
          limit: 20,
          offset,
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByText('CASO-001');

    const pagination = screen.getByRole('navigation', { name: 'Paginación' });
    expect(pagination).toHaveTextContent('Mostrando 1–20 de 45');

    fireEvent.click(within(pagination).getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('CASO-030');
    expect(window.location.search).toBe('?offset=20');
    expect(callsTo(calls, 'GET', '/api/cases?limit=20&offset=20')).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Buscar'), {
      target: { value: 'sin-resultados' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(
      await screen.findByRole('heading', { name: 'No encontramos casos' }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('?q=sin-resultados');
    expect(callsTo(calls, 'GET', '/api/cases?q=sin-resultados&limit=20&offset=0')).toHaveLength(
      1,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await screen.findByText('CASO-001');
    expect(window.location.search).toBe('');

    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'cerrado' } });
    await waitFor(() => {
      expect(window.location.search).toBe('?estado=cerrado');
    });
    expect(callsTo(calls, 'GET', '/api/cases?estado=cerrado&limit=20&offset=0')).toHaveLength(1);
  });

  it('elimina un caso con confirmación y refresca la lista', async () => {
    window.history.pushState({}, '', '/admin/casos');
    let cases = [makeCase({ id: 50, codigo: 'CASO-001', nombre: 'Caso ficticio' })];
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: ADMIN });
      }
      if (method === 'GET' && url.startsWith('/api/cases?')) {
        return jsonResponse({ cases, total: cases.length, limit: 20, offset: 0 });
      }
      if (method === 'DELETE' && url === '/api/cases/50') {
        cases = [];
        return emptyResponse();
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByText('CASO-001');

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar caso CASO-001' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar caso' });
    expect(within(dialog).getByText(/eliminará de forma lógica/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar caso' }));

    expect(await screen.findByText('Caso eliminado: CASO-001.')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Aún no hay casos' }),
    ).toBeInTheDocument();
    expect(callsTo(calls, 'DELETE', '/api/cases/50')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
