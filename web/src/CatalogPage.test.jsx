import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  apiError,
  callsTo,
  jsonResponse,
  mockApi,
} from '../test/helpers/apiMock.js';
import { CONTRACTS, makeCatalogItem } from '../test/helpers/fixtures.js';

const ADMIN = { id: 1, username: 'admin', rol: 'admin' };

function handleBaseData(url, method) {
  if (method === 'GET' && url === '/api/auth/me') {
    return jsonResponse({ user: ADMIN });
  }
  if (method === 'GET' && url === '/api/contracts') {
    return jsonResponse({ contracts: CONTRACTS });
  }
  return null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Catálogo', () => {
  it('muestra el aviso de sobrescritura, el error de carga y el estado vacío', async () => {
    window.history.pushState({}, '', '/admin/catalogo');
    let loads = 0;
    mockApi(({ url, method }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        loads += 1;
        if (loads === 1) {
          return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar el catálogo.');
        }
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar el catálogo' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No se pudo consultar el catálogo.')).toBeInTheDocument();
    expect(
      screen.getByText(/la próxima importación de los CSV del catálogo sobrescribe/),
    ).toBeInTheDocument();
    expect(screen.getByText(/desactiva los ítems propios que no estén en el CSV/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByRole('heading', { name: 'El catálogo está vacío' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear ítem' })).toBeInTheDocument();
  });

  it('sincroniza filtros con la URL, pagina y formatea el precio como texto decimal', async () => {
    window.history.pushState({}, '', '/admin/catalogo');
    const firstPage = [
      makeCatalogItem({
        id: 201,
        codigo: '1.01',
        descripcion: 'Actividad ficticia A',
        precio: '123456789012.345',
      }),
      makeCatalogItem({
        id: 202,
        codigo: '2.02',
        descripcion: 'Actividad ficticia B',
        contract_id: 2,
        contrato: CONTRACTS[1],
        activo: false,
      }),
    ];
    const { calls } = mockApi(({ url, method }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        const q = params.get('q');
        const offset = Number(params.get('offset'));
        if (q === 'sin-resultados') {
          return jsonResponse({ items: [], total: 0, limit: 20, offset });
        }
        if (offset === 20) {
          return jsonResponse({
            items: [
              makeCatalogItem({
                id: 230,
                codigo: '9.09',
                descripcion: 'Ítem página dos',
              }),
            ],
            total: 45,
            limit: 20,
            offset,
          });
        }
        return jsonResponse({ items: firstPage, total: 45, limit: 20, offset });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByText('Actividad ficticia A');

    expect(screen.getByText('$ 123.456.789.012,345')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Obras civiles mayores')).toBeInTheDocument();
    const pagination = screen.getByRole('navigation', { name: 'Paginación' });
    expect(pagination).toHaveTextContent('Mostrando 1–20 de 45');

    fireEvent.click(within(pagination).getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Ítem página dos');
    expect(window.location.search).toBe('?offset=20');
    expect(callsTo(calls, 'GET', '/api/catalog-items?limit=20&offset=20')).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Contrato'), { target: { value: '2' } });
    await waitFor(() => {
      expect(window.location.search).toBe('?contrato=2');
    });
    expect(
      callsTo(calls, 'GET', '/api/catalog-items?contract_id=2&limit=20&offset=0'),
    ).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'false' } });
    await waitFor(() => {
      expect(window.location.search).toBe('?contrato=2&activo=false');
    });
    expect(
      callsTo(calls, 'GET', '/api/catalog-items?contract_id=2&activo=false&limit=20&offset=0'),
    ).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Buscar'), {
      target: { value: 'sin-resultados' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(
      await screen.findByRole('heading', { name: 'No encontramos ítems' }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('?contrato=2&activo=false&q=sin-resultados');
    expect(
      callsTo(
        calls,
        'GET',
        '/api/catalog-items?q=sin-resultados&contract_id=2&activo=false&limit=20&offset=0',
      ),
    ).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await screen.findByText('Actividad ficticia A');
    expect(window.location.search).toBe('');
  });

  it('valida y crea un ítem enviando el precio como texto decimal sin convertirlo a número', async () => {
    window.history.pushState({}, '', '/admin/catalogo');
    let items = [];
    let createdBody = null;
    const { calls } = mockApi(({ url, method, body }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        return jsonResponse({ items, total: items.length, limit: 20, offset: 0 });
      }
      if (method === 'POST' && url === '/api/catalog-items') {
        createdBody = body;
        const created = {
          id: 300,
          contract_id: body.contract_id,
          codigo: body.codigo.replace(/,/gu, '.'),
          categoria: body.categoria,
          descripcion: body.descripcion,
          unidad: body.unidad === 'm2' ? 'M²' : body.unidad,
          precio: body.precio.replace(/^0+(?=\d)/u, ''),
          activo: true,
          contrato: CONTRACTS.find((contract) => contract.id === body.contract_id),
        };
        items = [created];
        return jsonResponse({ item: created }, { status: 201 });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'El catálogo está vacío' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo ítem' }));
    let dialog = await screen.findByRole('dialog', { name: 'Nuevo ítem de catálogo' });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/^Contrato/)).toBeEnabled();
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear ítem' }));
    expect(await within(dialog).findByText('Selecciona un contrato.')).toBeInTheDocument();
    expect(within(dialog).getByText('El código es obligatorio.')).toBeInTheDocument();
    expect(within(dialog).getByText('La categoría es obligatoria.')).toBeInTheDocument();
    expect(within(dialog).getByText('La descripción es obligatoria.')).toBeInTheDocument();
    expect(within(dialog).getByText('La unidad es obligatoria.')).toBeInTheDocument();
    expect(within(dialog).getByText('El precio es obligatorio.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/catalog-items')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText(/^Contrato/), {
      target: { value: '2' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Código/), {
      target: { value: '1,50' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Categoría/), {
      target: { value: 'Categoría ficticia' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Descripción/), {
      target: { value: 'Ítem ficticio creado' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Unidad/), {
      target: { value: 'm2' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Precio/), {
      target: { value: '000123.450' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear ítem' }));

    expect(await screen.findByText('Ítem de catálogo creado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Ítem ficticio creado')).toBeInTheDocument();
    expect(createdBody).toEqual({
      contract_id: 2,
      codigo: '1,50',
      categoria: 'Categoría ficticia',
      descripcion: 'Ítem ficticio creado',
      unidad: 'm2',
      precio: '000123.450',
    });
    expect(screen.getByText('M²')).toBeInTheDocument();
    expect(screen.getByText('$ 123,45')).toBeInTheDocument();
  });

  it('muestra bajo el contrato el error de la API al intentar cambiar de contrato', async () => {
    window.history.pushState({}, '', '/admin/catalogo');
    const item = makeCatalogItem({
      id: 201,
      contract_id: 1,
      codigo: '1.01',
      descripcion: 'Actividad ficticia A',
      precio: '1250.000',
    });
    let patchBody = null;
    const { calls } = mockApi(({ url, method, body }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        return jsonResponse({ items: [item], total: 1, limit: 20, offset: 0 });
      }
      if (method === 'PATCH' && url === '/api/catalog-items/201') {
        patchBody = body;
        return apiError(400, 'VALIDATION_ERROR', 'No se puede cambiar el contrato.', {
          fields: {
            contract_id:
              'No se puede cambiar el contrato: el ítem está asociado a casos de otro grupo de búsqueda.',
          },
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByText('Actividad ficticia A');

    fireEvent.click(
      screen.getByRole('button', { name: 'Editar 1.01 - Actividad ficticia A' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Editar ítem de catálogo' });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/^Contrato/)).toBeEnabled();
    });
    expect(within(dialog).getByLabelText(/^Precio/)).toHaveValue('1250.000');
    expect(within(dialog).getByLabelText(/^Unidad/)).toHaveValue('M²');

    fireEvent.change(within(dialog).getByLabelText(/^Contrato/), {
      target: { value: '2' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await within(dialog).findByText(
        'No se puede cambiar el contrato: el ítem está asociado a casos de otro grupo de búsqueda.',
      ),
    ).toBeInTheDocument();
    const contractSelect = within(dialog).getByLabelText(/^Contrato/);
    expect(contractSelect).toHaveAttribute('aria-invalid', 'true');
    expect(patchBody).toEqual({
      contract_id: 2,
      codigo: '1.01',
      categoria: 'Categoría Ficticia A',
      descripcion: 'Actividad ficticia A',
      unidad: 'M²',
      precio: '1250.000',
    });
    expect(callsTo(calls, 'PATCH', '/api/catalog-items/201')).toHaveLength(1);
  });

  it('desactiva y reactiva con confirmación, sin borrado físico', async () => {
    window.history.pushState({}, '', '/admin/catalogo');
    let item = makeCatalogItem({
      id: 201,
      codigo: '1.01',
      descripcion: 'Actividad ficticia A',
    });
    const { calls } = mockApi(({ url, method, body }) => {
      const base = handleBaseData(url, method);
      if (base) {
        return base;
      }
      if (method === 'GET' && url.startsWith('/api/catalog-items?')) {
        return jsonResponse({ items: [item], total: 1, limit: 20, offset: 0 });
      }
      if (method === 'PATCH' && url === '/api/catalog-items/201') {
        item = { ...item, activo: body.activo };
        return jsonResponse({ item });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByText('Actividad ficticia A');
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Desactivar 1.01 - Actividad ficticia A' }),
    );
    let dialog = await screen.findByRole('dialog', { name: 'Desactivar ítem' });
    expect(within(dialog).getByText(/dejará de aparecer en la búsqueda/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Ítem desactivado: 1.01.')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Reactivar 1.01 - Actividad ficticia A' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Inactivo')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/catalog-items/201')[0].body).toEqual({
      activo: false,
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Reactivar 1.01 - Actividad ficticia A' }),
    );
    dialog = await screen.findByRole('dialog', { name: 'Reactivar ítem' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reactivar' }));

    expect(await screen.findByText('Ítem reactivado: 1.01.')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Desactivar 1.01 - Actividad ficticia A' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/catalog-items/201')[1].body).toEqual({
      activo: true,
    });
  });
});
