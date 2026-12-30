import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { ErrorPanel, FullPageLoader } from '../components/Feedback.jsx';

export function RequireManager() {
  const { status, error, refresh, notice } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <FullPageLoader label="Verificando sesión…" />;
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-lg">
          <ErrorPanel
            title="No pudimos verificar tu sesión"
            message={error ?? 'Revisa tu conexión e intenta de nuevo.'}
            onRetry={() => refresh()}
          />
        </div>
      </div>
    );
  }

  if (status !== 'authenticated') {
    return (
      <Navigate
        to="/admin/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          notice,
        }}
      />
    );
  }

  return <Outlet />;
}

export function RequireAdmin({ children }) {
  const { user } = useAuth();
  if (user?.rol !== 'admin') {
    return <AccessDenied />;
  }
  return children;
}

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
        <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
          <path
            d="M12 8v5M12 16.5v.2M10.3 4.8 3.6 17a2 2 0 0 0 1.8 3h13.2a2 2 0 0 0 1.8-3L13.7 4.8a2 2 0 0 0-3.4 0Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Acceso restringido</h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">
        Solo un administrador puede gestionar los usuarios del sistema.
      </p>
      <Link
        to="/admin/casos"
        className="mt-5 inline-flex text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline"
      >
        Volver a casos
      </Link>
    </div>
  );
}
