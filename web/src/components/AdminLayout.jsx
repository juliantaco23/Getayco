import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Brand from './Brand.jsx';
import Button from './Button.jsx';

function Icon({ children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const navLinkClass = ({ isActive }) =>
  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
    isActive
      ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

function roleLabel(role) {
  return role === 'admin' ? 'Administrador' : 'Gerente';
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const links = [
    {
      to: '/admin/casos',
      label: 'Casos',
      icon: <Icon><rect x="5" y="4" width="14" height="16" rx="2" /><path d="M9 9h6M9 13h6M9 17h3" /></Icon>,
    },
    {
      to: '/admin/catalogo',
      label: 'Catálogo',
      icon: <Icon><path d="M5 6.5 12 4l7 2.5-7 2.5-7-2.5Z" /><path d="M5 11.5 12 14l7-2.5M5 16.5 12 19l7-2.5" /></Icon>,
    },
    { to: '/admin/trabajadores', label: 'Trabajadores', icon: <Icon><path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19" /><circle cx="10" cy="8" r="3.2" /></Icon> },
    ...(user?.rol === 'admin'
      ? [{ to: '/admin/usuarios', label: 'Usuarios', icon: <Icon><path d="M15 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-4A3.5 3.5 0 0 0 4 17.5V19" /><circle cx="9.5" cy="8" r="3.2" /><path d="M17 11h4M19 9v4" /></Icon> }]
      : []),
    {
      to: '/admin/cambiar-contrasena',
      label: 'Cambiar mi contraseña',
      icon: <Icon><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></Icon>,
    },
  ];

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/admin/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-5 py-5">
          <Brand />
        </div>
        <nav aria-label="Navegación principal" className="flex-1 space-y-1 px-3 py-4">
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Gestión
          </p>
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} className={navLinkClass}>
              {link.icon}
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-extrabold uppercase text-brand-800"
            >
              {user?.username?.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-800">{user?.username}</p>
              <p className="text-xs text-slate-500">{roleLabel(user?.rol)}</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <div className="lg:hidden">
              <Brand subtitle="Admin" />
            </div>
            <div className="hidden lg:block">
              <p className="text-sm font-semibold text-slate-800">Panel de administración</p>
              <p className="text-xs text-slate-500">Getayco</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-right sm:block">
                <span className="block text-sm font-semibold text-slate-700">
                  {user?.username}
                </span>
                <span className="block text-xs text-slate-500">{roleLabel(user?.rol)}</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? 'Cerrando…' : 'Cerrar sesión'}
              </Button>
            </div>
          </div>
          <nav
            aria-label="Navegación principal móvil"
            className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 lg:hidden"
          >
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    isActive
                      ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
