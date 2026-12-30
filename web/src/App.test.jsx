import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  apiError,
  callsTo,
  emptyResponse,
  jsonResponse,
  mockApi,
} from '../test/helpers/apiMock.js';

function goTo(path) {
  window.history.pushState({}, '', path);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Autenticación y acceso a /admin', () => {
  it('muestra el login, inicia sesión y vuelve a la ruta solicitada', async () => {
    goTo('/admin/trabajadores');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
      }
      if (method === 'POST' && url === '/api/auth/login') {
        return jsonResponse({ user: { id: 7, username: 'gerente', rol: 'gerente' } });
      }
      if (method === 'GET' && url === '/api/workers') {
        return jsonResponse({ workers: [] });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Usuario/), { target: { value: 'gerente' } });
    fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'una-clave-larga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { name: 'Trabajadores' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Aún no hay trabajadores' }),
    ).toBeInTheDocument();
    const loginCall = callsTo(calls, 'POST', '/api/auth/login')[0];
    expect(loginCall.body).toEqual({ username: 'gerente', password: 'una-clave-larga' });
    expect(window.location.pathname).toBe('/admin/trabajadores');
  });

  it('muestra los errores de validación del login sin llamar a la API', async () => {
    goTo('/admin/login');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText('El usuario es obligatorio.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña es obligatoria.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/auth/login')).toHaveLength(0);
  });

  it('informa el bloqueo temporal y el tiempo de espera del login', async () => {
    goTo('/admin/login');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
      }
      if (method === 'POST' && url === '/api/auth/login') {
        return apiError(429, 'ACCOUNT_TEMPORARILY_LOCKED', 'La cuenta está bloqueada temporalmente.', {
          headers: { 'Retry-After': '900' },
        });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Inicia sesión' });
    fireEvent.change(screen.getByLabelText(/Usuario/), { target: { value: 'gerente' } });
    fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'clave-incorrecta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La cuenta está bloqueada temporalmente. Podrás intentarlo de nuevo en 15 minutos.',
    );
  });

  it('impide entrar al panel con una sesión de trabajador y permite cerrarla', async () => {
    goTo('/admin');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ worker: { id: 4, nombre: 'Trabajador ficticio' } });
      }
      if (method === 'POST' && url === '/api/auth/logout') {
        return emptyResponse();
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Hay una sesión de trabajador activa' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Trabajador ficticio tiene una sesión abierta/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión de trabajador' }));

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/auth/logout')).toHaveLength(1);
  });

  it('cierra la sesión local y vuelve al login cuando una petición responde 401', async () => {
    goTo('/admin/trabajadores');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 1, username: 'admin', rol: 'admin' } });
      }
      if (method === 'GET' && url === '/api/workers') {
        return apiError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.');
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Tu sesión venció.');
  });

  it('oculta Usuarios a un gerente y muestra acceso restringido en la ruta directa', async () => {
    goTo('/admin/usuarios');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 7, username: 'gerente', rol: 'gerente' } });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Acceso restringido' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
    expect(callsTo(calls, 'GET', '/api/users')).toHaveLength(0);
  });

  it('cierra la sesión desde el panel y vuelve al login', async () => {
    goTo('/admin/trabajadores');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 1, username: 'admin', rol: 'admin' } });
      }
      if (method === 'GET' && url === '/api/workers') {
        return jsonResponse({ workers: [] });
      }
      if (method === 'POST' && url === '/api/auth/logout') {
        return emptyResponse();
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Trabajadores' });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/auth/logout')).toHaveLength(1);
  });

  it('muestra Usuarios en la navegación cuando la sesión es de admin', async () => {
    goTo('/admin/trabajadores');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 1, username: 'admin', rol: 'admin' } });
      }
      if (method === 'GET' && url === '/api/workers') {
        return jsonResponse({ workers: [] });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Trabajadores' });
    expect(screen.getAllByRole('link', { name: 'Usuarios' }).length).toBeGreaterThan(0);
  });
});

describe('Cambiar mi contraseña', () => {
  it('valida los campos localmente antes de enviar', async () => {
    goTo('/admin/cambiar-contrasena');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 7, username: 'gerente', rol: 'gerente' } });
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Cambiar mi contraseña' });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    expect(await screen.findByText('La contraseña actual es obligatoria.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña es obligatoria.')).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/auth/change-password')).toHaveLength(0);
  });

  it('envía la contraseña actual y la nueva, y limpia el formulario al terminar', async () => {
    goTo('/admin/cambiar-contrasena');
    const { calls } = mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 7, username: 'gerente', rol: 'gerente' } });
      }
      if (method === 'POST' && url === '/api/auth/change-password') {
        return emptyResponse();
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Cambiar mi contraseña' });
    fireEvent.change(screen.getByLabelText(/Contraseña actual/), {
      target: { value: 'clave-anterior-segura' },
    });
    fireEvent.change(screen.getByLabelText(/^Nueva contraseña/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    expect(
      await screen.findByText('Contraseña actualizada. Las demás sesiones abiertas se cerraron.'),
    ).toBeInTheDocument();
    expect(callsTo(calls, 'POST', '/api/auth/change-password')[0].body).toEqual({
      current_password: 'clave-anterior-segura',
      new_password: 'clave-nueva-segura',
    });
    await waitFor(() => {
      expect(screen.getByLabelText(/Contraseña actual/)).toHaveValue('');
    });
    expect(screen.getByLabelText(/^Nueva contraseña/)).toHaveValue('');
    expect(screen.getByLabelText(/Confirmar nueva contraseña/)).toHaveValue('');
  });

  it('asocia el rechazo de contraseña actual al campo correspondiente', async () => {
    goTo('/admin/cambiar-contrasena');
    mockApi(({ url, method }) => {
      if (method === 'GET' && url === '/api/auth/me') {
        return jsonResponse({ user: { id: 7, username: 'gerente', rol: 'gerente' } });
      }
      if (method === 'POST' && url === '/api/auth/change-password') {
        return apiError(400, 'INVALID_CURRENT_PASSWORD', 'La contraseña actual no es correcta.');
      }
      throw new Error(`Petición inesperada: ${method} ${url}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: 'Cambiar mi contraseña' });
    fireEvent.change(screen.getByLabelText(/Contraseña actual/), {
      target: { value: 'clave-equivocada' },
    });
    fireEvent.change(screen.getByLabelText(/^Nueva contraseña/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/), {
      target: { value: 'clave-nueva-segura' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    const current = screen.getByLabelText(/Contraseña actual/);
    await waitFor(() => {
      expect(current).toHaveAttribute('aria-invalid', 'true');
    });
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
    expect(current).toHaveAccessibleDescription('La contraseña actual no es correcta.');
  });
});
