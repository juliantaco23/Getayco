import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Button from '../components/Button.jsx';
import { Alert, EmptyState, ErrorPanel, PageLoader } from '../components/Feedback.jsx';
import {
  PasswordField,
  SelectField,
  TextField,
} from '../components/FormControls.jsx';
import Modal, { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import {
  fieldErrorsFrom,
  validatePassword,
  validatePasswordConfirmation,
  validateUsername,
} from '../lib/validation.js';

const ROLE_LABELS = {
  admin: 'Administrador',
  gerente: 'Gerente',
};

function StatusBadge({ active }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        active
          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
          : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-400'}`}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function CreateUserModal({ onClose, onSaved }) {
  const [values, setValues] = useState({
    username: '',
    role: 'gerente',
    password: '',
    confirmation: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setFormError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const usernameError = validateUsername(values.username);
    if (usernameError) {
      nextErrors.username = usernameError;
    }
    const passwordError = validatePassword(values.password);
    if (passwordError) {
      nextErrors.password = passwordError;
    }
    const confirmationError = validatePasswordConfirmation(
      values.password,
      values.confirmation,
    );
    if (confirmationError) {
      nextErrors.confirmation = confirmationError;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    setFormError('');
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: {
          username: values.username.trim(),
          password: values.password,
          rol: values.role,
        },
      });
      await onSaved(`Usuario creado: ${values.username.trim()}.`);
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error, ['username', 'password', 'rol']);
      const nextFieldErrors = {};
      if (fieldErrors.username) {
        nextFieldErrors.username = fieldErrors.username;
      }
      if (fieldErrors.password) {
        nextFieldErrors.password = fieldErrors.password;
      }
      if (Object.keys(nextFieldErrors).length > 0) {
        setErrors(nextFieldErrors);
      } else {
        setFormError(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title="Nuevo usuario"
      description="Crea una cuenta para otra persona del equipo. La contraseña debe tener entre 12 y 128 caracteres."
    >
      {formError ? <Alert className="mb-4">{formError}</Alert> : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <TextField
          id="new-user-username"
          label="Usuario"
          value={values.username}
          onChange={(event) => update('username', event.target.value)}
          error={errors.username}
          hint="Entre 3 y 100 caracteres: letras, números, punto, guion y guion bajo."
          maxLength={100}
          autoComplete="off"
          autoFocus
          required
        />
        <SelectField
          id="new-user-role"
          label="Rol"
          value={values.role}
          onChange={(event) => update('role', event.target.value)}
          error={errors.role}
          required
        >
          <option value="gerente">Gerente</option>
          <option value="admin">Administrador</option>
        </SelectField>
        <PasswordField
          id="new-user-password"
          label="Contraseña"
          value={values.password}
          onChange={(event) => update('password', event.target.value)}
          error={errors.password}
          autoComplete="new-password"
          required
        />
        <PasswordField
          id="new-user-password-confirmation"
          label="Confirmar contraseña"
          value={values.confirmation}
          onChange={(event) => update('confirmation', event.target.value)}
          error={errors.confirmation}
          autoComplete="new-password"
          required
        />
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Creando…' : 'Crear usuario'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResetUserPasswordModal({ user, onClose, onSaved }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const passwordError = validatePassword(password);
    if (passwordError) {
      nextErrors.password = passwordError;
    }
    const confirmationError = validatePasswordConfirmation(password, confirmation);
    if (confirmationError) {
      nextErrors.confirmation = confirmationError;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    setFormError('');
    try {
      await apiRequest(`/users/${user.id}/reset-password`, {
        method: 'POST',
        body: { new_password: password },
      });
      await onSaved(
        `Contraseña restablecida. Se cerraron las sesiones de ${user.username} y se desbloqueó la cuenta.`,
      );
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error, ['new_password']);
      if (fieldErrors.new_password) {
        setErrors({ password: fieldErrors.new_password });
      } else {
        setFormError(error.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title="Restablecer contraseña"
      description={`Asigna una contraseña nueva a ${user.username}. Se cerrarán todas sus sesiones y la cuenta se desbloqueará.`}
    >
      {formError ? <Alert className="mb-4">{formError}</Alert> : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <PasswordField
          id="reset-user-password"
          label="Contraseña nueva"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setErrors((current) => ({ ...current, password: '' }));
            setFormError('');
          }}
          error={errors.password}
          hint="Entre 12 y 128 caracteres."
          autoComplete="new-password"
          autoFocus
          required
        />
        <PasswordField
          id="reset-user-password-confirmation"
          label="Confirmar contraseña nueva"
          value={confirmation}
          onChange={(event) => {
            setConfirmation(event.target.value);
            setErrors((current) => ({ ...current, confirmation: '' }));
            setFormError('');
          }}
          error={errors.confirmation}
          autoComplete="new-password"
          required
        />
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Restableciendo…' : 'Restablecer contraseña'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [toggleState, setToggleState] = useState(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [toggleError, setToggleError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const fetchUsers = useCallback(async ({ signal } = {}) => {
    try {
      const data = await apiRequest('/users', { signal });
      setLoadError('');
      setUsers(data.users);
      setStatus('ready');
    } catch (error) {
      if (isAbortError(error)) {
        return;
      }
      setLoadError(error.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiRequest('/users', { signal: controller.signal })
      .then((data) => {
        if (active) {
          setLoadError('');
          setUsers(data.users);
          setStatus('ready');
        }
      })
      .catch((error) => {
        if (active && !isAbortError(error)) {
          setLoadError(error.message);
          setStatus('error');
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  function retryLoad() {
    setStatus('loading');
    setReloadKey((current) => current + 1);
  }

  async function handleSaved(message) {
    setModal(null);
    setNotice(message);
    await fetchUsers();
  }

  async function confirmToggle() {
    if (!toggleState) {
      return;
    }
    const { user } = toggleState;
    const wasActive = user.activo;
    setToggleBusy(true);
    setToggleError('');
    try {
      await apiRequest(`/users/${user.id}`, {
        method: 'PATCH',
        body: { activo: !wasActive },
      });
      const message = wasActive
        ? `Usuario desactivado. Se cerraron las sesiones de ${user.username}.`
        : `Usuario reactivado: ${user.username}.`;
      setToggleState(null);
      setNotice(message);
      await fetchUsers();
    } catch (error) {
      setToggleError(error.message);
    } finally {
      setToggleBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Administración"
        title="Usuarios"
        description="Gestiona las cuentas de administradores y gerentes que pueden ingresar al panel."
        actions={
          <Button onClick={() => { setNotice(''); setModal({ type: 'create' }); }}>
            Nuevo usuario
          </Button>
        }
      />

      {notice ? <Alert variant="success" className="mb-5">{notice}</Alert> : null}

      {status === 'loading' ? <PageLoader label="Cargando usuarios…" /> : null}

      {status === 'error' ? (
        <ErrorPanel
          title="No pudimos cargar los usuarios"
          message={loadError}
          onRetry={retryLoad}
        />
      ) : null}

      {status === 'ready' && users.length === 0 ? (
        <EmptyState
          title="No hay usuarios registrados"
          description="Crea una cuenta para que otra persona pueda ingresar al panel."
          action={<Button onClick={() => setModal({ type: 'create' })}>Crear usuario</Button>}
        />
      ) : null}

      {status === 'ready' && users.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Usuario</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Rol</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Estado</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => {
                  const isSelf = user.id === currentUser?.id;
                  return (
                    <tr key={user.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span className="font-semibold text-slate-800">{user.username}</span>
                        {isSelf ? (
                          <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800 ring-1 ring-brand-200">
                            Tu cuenta
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {ROLE_LABELS[user.rol] ?? user.rol}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge active={user.activo} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap justify-end gap-2">
                          {isSelf ? (
                            <Link
                              to="/admin/cambiar-contrasena"
                              className="inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                              Cambiar mi contraseña
                            </Link>
                          ) : (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Restablecer contraseña de ${user.username}`}
                                onClick={() => {
                                  setNotice('');
                                  setModal({ type: 'reset', user });
                                }}
                              >
                                Restablecer contraseña
                              </Button>
                              {user.activo ? (
                                <Button
                                  variant="dangerOutline"
                                  size="sm"
                                  aria-label={`Desactivar a ${user.username}`}
                                  onClick={() => {
                                    setNotice('');
                                    setToggleError('');
                                    setToggleState({ user });
                                  }}
                                >
                                  Desactivar
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  aria-label={`Reactivar a ${user.username}`}
                                  onClick={() => {
                                    setNotice('');
                                    setToggleError('');
                                    setToggleState({ user });
                                  }}
                                >
                                  Reactivar
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {modal?.type === 'create' ? (
        <CreateUserModal onClose={() => setModal(null)} onSaved={handleSaved} />
      ) : null}
      {modal?.type === 'reset' ? (
        <ResetUserPasswordModal
          user={modal.user}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toggleState)}
        title={toggleState?.user.activo ? 'Desactivar usuario' : 'Reactivar usuario'}
        description={
          toggleState?.user.activo ? (
            <>
              <strong className="font-semibold text-slate-800">{toggleState.user.username}</strong>{' '}
              dejará de poder ingresar al panel y sus sesiones abiertas se cerrarán. Podrás
              reactivarlo más adelante.
            </>
          ) : (
            <>
              <strong className="font-semibold text-slate-800">{toggleState?.user.username}</strong>{' '}
              podrá volver a ingresar con su contraseña actual.
            </>
          )
        }
        confirmLabel={toggleState?.user.activo ? 'Desactivar' : 'Reactivar'}
        variant={toggleState?.user.activo ? 'danger' : 'primary'}
        busy={toggleBusy}
        error={toggleError}
        onConfirm={confirmToggle}
        onCancel={() => {
          if (!toggleBusy) {
            setToggleState(null);
            setToggleError('');
          }
        }}
      />
    </>
  );
}
