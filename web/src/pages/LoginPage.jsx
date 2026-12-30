import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Brand from '../components/Brand.jsx';
import Button from '../components/Button.jsx';
import { Alert, ErrorPanel, FullPageLoader } from '../components/Feedback.jsx';
import { PasswordField, TextField } from '../components/FormControls.jsx';
import { fieldErrorsFrom } from '../lib/validation.js';

function waitText(seconds) {
  if (!seconds) {
    return '';
  }
  if (seconds < 60) {
    return ` Podrás intentarlo de nuevo en ${seconds} segundos.`;
  }
  const minutes = Math.ceil(seconds / 60);
  return ` Podrás intentarlo de nuevo en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`;
}

function LoginShell({ children }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-100 px-4 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-brand-200/40 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-amber-100/70 blur-3xl"
      />
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  );
}

export default function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const [values, setValues] = useState({ username: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closingWorker, setClosingWorker] = useState(false);

  const rawFrom = location.state?.from;
  const target =
    typeof rawFrom === 'string' &&
    rawFrom.startsWith('/admin') &&
    !rawFrom.startsWith('/admin/login')
      ? rawFrom
      : '/admin';

  if (auth.status === 'loading') {
    return <FullPageLoader label="Verificando sesión…" />;
  }

  if (auth.status === 'error') {
    return (
      <LoginShell>
        <ErrorPanel
          title="No pudimos verificar tu sesión"
          message={auth.error}
          onRetry={() => auth.refresh()}
        />
      </LoginShell>
    );
  }

  if (auth.status === 'authenticated') {
    return <Navigate to={target} replace />;
  }

  if (auth.status === 'worker') {
    async function closeWorkerSession() {
      setClosingWorker(true);
      try {
        await auth.logout();
      } finally {
        setClosingWorker(false);
      }
    }

    return (
      <LoginShell>
        <div className="rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xl shadow-slate-900/5">
          <div className="flex justify-center">
            <Brand subtitle="Acceso administrativo" />
          </div>
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left">
            <h1 className="text-base font-bold text-slate-900">Hay una sesión de trabajador activa</h1>
            <p className="mt-1.5 text-sm leading-6 text-slate-600">
              {auth.worker?.nombre
                ? `${auth.worker.nombre} tiene una sesión abierta en este navegador.`
                : 'Hay una sesión de trabajador abierta en este navegador.'}{' '}
              Ciérrala para ingresar al panel de gerencia.
            </p>
          </div>
          <Button
            className="mt-5 w-full"
            onClick={closeWorkerSession}
            disabled={closingWorker}
          >
            {closingWorker ? 'Cerrando sesión…' : 'Cerrar sesión de trabajador'}
          </Button>
        </div>
      </LoginShell>
    );
  }

  const notice = location.state?.notice ?? auth.notice;

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: '' }));
    }
    if (formError) {
      setFormError('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!values.username.trim()) {
      nextErrors.username = 'El usuario es obligatorio.';
    }
    if (!values.password) {
      nextErrors.password = 'La contraseña es obligatoria.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    setFormError('');
    try {
      await auth.login(values.username.trim(), values.password);
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error, ['username', 'password']);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      } else {
        setFormError(`${error.message}${waitText(error.retryAfterSeconds)}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <LoginShell>
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-8">
        <div className="flex justify-center">
          <Brand subtitle="Acceso administrativo" />
        </div>
        <div className="mt-6 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Inicia sesión
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Ingresa con tu usuario y contraseña para administrar la operación.
          </p>
        </div>

        {notice ? (
          <Alert variant="info" className="mt-5">
            {notice}
          </Alert>
        ) : null}

        {formError ? (
          <Alert variant="error" className="mt-5">
            {formError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <TextField
            id="login-username"
            label="Usuario"
            name="username"
            value={values.username}
            onChange={(event) => update('username', event.target.value)}
            error={errors.username}
            autoComplete="username"
            autoFocus
            required
          />
          <PasswordField
            id="login-password"
            label="Contraseña"
            name="password"
            value={values.password}
            onChange={(event) => update('password', event.target.value)}
            error={errors.password}
            autoComplete="current-password"
            required
          />
          <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy}>
            {busy ? 'Ingresando…' : 'Iniciar sesión'}
          </Button>
        </form>

        <p className="mt-6 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-500">
          Acceso exclusivo para administradores y gerentes. Si olvidaste tu contraseña, pide a
          un administrador que la restablezca.
        </p>
      </div>
    </LoginShell>
  );
}
