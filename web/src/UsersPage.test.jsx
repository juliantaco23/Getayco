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

function setupUsers(initialUsers, { failFirstLoad = false } = {}) {
  window.history.pushState({}, '', '/admin/usuarios');
  const users = initialUsers.map((user) => ({ ...user }));
  let nextId = Math.max(1, ...users.map((user) => user.id)) + 1;
  let userLoads = 0;

  const { calls } = mockApi(({ url, method, body }) => {
    if (method === 'GET' && url === '/api/auth/me') {
      return jsonResponse({ user: ADMIN });
    }
    if (method === 'GET' && url === '/api/users') {
      userLoads += 1;
      if (failFirstLoad && userLoads === 1) {
        return apiError(500, 'INTERNAL_ERROR', 'No se pudo consultar la lista.');
      }
      return jsonResponse({ users: users.map((user) => ({ ...user })) });
    }
    if (method === 'POST' && url === '/api/users') {
      if (users.some((item) => item.username === body.username)) {
        return apiError(409, 'CONFLICT', 'Ya existe un usuario con ese nombre de usuario.');
      }
      const user = {
        id: nextId,
        username: body.username,
        rol: body.rol,
        activo: true,
      };
      nextId += 1;
      users.push(user);
      return jsonResponse({ user: { ...user } }, { status: 201 });
    }
    const match = url.match(/^\/api\/users\/(\d+)(\/reset-password)?$/u);
    if (match) {
      const id = Number(match[1]);
      const user = users.find((item) => item.id === id);
      if (!user) {
        return apiError(404, 'NOT_FOUND', 'Usuario no encontrado.');
      }
      if (method === 'PATCH' && !match[2]) {
        if (user.id === ADMIN.id && body.activo === false) {
          return apiError(400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.');
        }
        user.activo = body.activo;
        return jsonResponse({ user: { ...user } });
      }
      if (method === 'POST' && match[2]) {
        return emptyResponse();
      }
    }
    throw new Error(`Petición inesperada: ${method} ${url}`);
  });

  return { calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Usuarios', () => {
  it('muestra error de carga y permite reintentar hasta el estado vacío', async () => {
    setupUsers([], { failFirstLoad: true });
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'No pudimos cargar los usuarios' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByRole('heading', { name: 'No hay usuarios registrados' }),
    ).toBeInTheDocument();
  });

  it('muestra la cuenta propia sin acciones de desactivar o restablecer', async () => {
    setupUsers([
      { id: 1, username: 'admin', rol: 'admin', activo: true },
      { id: 2, username: 'gerente1', rol: 'gerente', activo: true },
    ]);
    render(<App />);
    await screen.findByText('gerente1');

    const ownRow = screen.getByText('Tu cuenta').closest('tr');
    expect(within(ownRow).getByText('Tu cuenta')).toBeInTheDocument();
    expect(within(ownRow).getByRole('link', { name: 'Cambiar mi contraseña' })).toBeInTheDocument();
    expect(within(ownRow).queryByRole('button')).not.toBeInTheDocument();

    const otherRow = screen.getByText('gerente1').closest('tr');
    expect(
      within(otherRow).getByRole('button', { name: 'Restablecer contraseña de gerente1' }),
    ).toBeInTheDocument();
    expect(within(otherRow).getByRole('button', { name: 'Desactivar a gerente1' })).toBeInTheDocument();
  });

  it('valida y crea un usuario con rol seleccionado', async () => {
    const { calls } = setupUsers([{ id: 1, username: 'admin', rol: 'admin', activo: true }]);
    render(<App />);
    await screen.findByText('Tu cuenta');

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo usuario' }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo usuario' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialog).findByText('El usuario es obligatorio.')).toBeInTheDocument();
    expect(within(dialog).getByText('La contraseña es obligatoria.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^Usuario/), {
      target: { value: 'nuevo.admin' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Rol/), { target: { value: 'admin' } });
    fireEvent.change(within(dialog).getByLabelText(/^Contraseña/), {
      target: { value: 'clave-larga-segura' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar contraseña/), {
      target: { value: 'clave-larga-segura' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Usuario creado: nuevo.admin.')).toBeInTheDocument();
    expect(screen.getByText('nuevo.admin')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/users')[0].body).toEqual({
      username: 'nuevo.admin',
      password: 'clave-larga-segura',
      rol: 'admin',
    });
  });

  it('restablece contraseña y desactiva/reactiva a otro usuario con confirmación', async () => {
    const { calls } = setupUsers([
      { id: 1, username: 'admin', rol: 'admin', activo: true },
      { id: 2, username: 'gerente1', rol: 'gerente', activo: true },
    ]);
    render(<App />);
    await screen.findByText('gerente1');

    fireEvent.click(
      screen.getByRole('button', { name: 'Restablecer contraseña de gerente1' }),
    );
    let dialog = screen.getByRole('dialog', { name: 'Restablecer contraseña' });
    fireEvent.change(within(dialog).getByLabelText(/^Contraseña nueva/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar contraseña nueva/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restablecer contraseña' }));

    expect(
      await screen.findByText(
        'Contraseña restablecida. Se cerraron las sesiones de gerente1 y se desbloqueó la cuenta.',
      ),
    ).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/users/2/reset-password')[0].body).toEqual({
      new_password: 'clave-nueva-segura',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar a gerente1' }));
    dialog = screen.getByRole('dialog', { name: 'Desactivar usuario' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText(/Usuario desactivado/)).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/users/2')[0].body).toEqual({ activo: false });
    await waitFor(() => {
      expect(screen.getByText('Inactivo')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reactivar a gerente1' }));
    dialog = screen.getByRole('dialog', { name: 'Reactivar usuario' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Usuario reactivado: gerente1.')).toBeInTheDocument();
    expect(callsTo(calls, 'PATCH', '/api/users/2')[1].body).toEqual({ activo: true });
    await waitFor(() => {
      expect(screen.queryByText('Inactivo')).not.toBeInTheDocument();
    });
  });

  it('muestra el error de la API si el nombre de usuario ya existe', async () => {
    setupUsers([
      { id: 1, username: 'admin', rol: 'admin', activo: true },
      { id: 2, username: 'gerente1', rol: 'gerente', activo: true },
    ]);
    render(<App />);
    await screen.findByText('gerente1');

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo usuario' }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo usuario' });
    fireEvent.change(within(dialog).getByLabelText(/^Usuario/), {
      target: { value: 'gerente1' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Contraseña/), {
      target: { value: 'clave-larga-segura' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Confirmar contraseña/), {
      target: { value: 'clave-larga-segura' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear usuario' }));

    expect(
      await within(dialog).findByText('Ya existe un usuario con ese nombre de usuario.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nuevo usuario' })).toBeInTheDocument();
  });
});
