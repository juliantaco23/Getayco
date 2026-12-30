import { useCallback, useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import { Alert, EmptyState, ErrorPanel, PageLoader } from '../components/Feedback.jsx';
import { PasswordField, TextField } from '../components/FormControls.jsx';
import Modal, { ConfirmDialog } from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { apiRequest, isAbortError } from '../lib/api.js';
import {
  fieldErrorsFrom,
  validatePin,
  validatePinConfirmation,
  validateWorkerName,
} from '../lib/validation.js';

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

function WorkerFormModal({ worker, onClose, onSaved }) {
  const editing = Boolean(worker);
  const [name, setName] = useState(worker?.nombre ?? '');
  const [pin, setPin] = useState('');
  const [pinConfirmation, setPinConfirmation] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function clearError(field) {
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
    const nameError = validateWorkerName(name);
    if (nameError) {
      nextErrors.name = nameError;
    }
    if (!editing) {
      const pinError = validatePin(pin);
      if (pinError) {
        nextErrors.pin = pinError;
      }
      const confirmationError = validatePinConfirmation(pin, pinConfirmation);
      if (confirmationError) {
        nextErrors.pinConfirmation = confirmationError;
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setBusy(true);
    setFormError('');
    try {
      if (editing) {
        await apiRequest(`/workers/${worker.id}`, {
          method: 'PATCH',
          body: { nombre: name.trim() },
        });
        await onSaved('Trabajador actualizado.');
      } else {
        await apiRequest('/workers', {
          method: 'POST',
          body: { nombre: name.trim(), pin },
        });
        await onSaved('Trabajador creado.');
      }
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error, ['nombre', 'pin']);
      const nextFieldErrors = {};
      if (fieldErrors.nombre) {
        nextFieldErrors.name = fieldErrors.nombre;
      }
      if (fieldErrors.pin) {
        nextFieldErrors.pin = fieldErrors.pin;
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
      title={editing ? 'Editar trabajador' : 'Nuevo trabajador'}
      description={
        editing
          ? 'Corrige el nombre con el que el trabajador inicia sesión.'
          : 'El trabajador ingresará a /campo con su nombre y un PIN de 4 dígitos.'
      }
    >
      {formError ? (
        <Alert className="mb-4">{formError}</Alert>
      ) : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <TextField
          id="worker-name"
          label="Nombre"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            clearError('name');
          }}
          error={errors.name}
          maxLength={150}
          autoComplete="off"
          autoFocus
          required
        />
        {!editing ? (
          <>
            <PasswordField
              id="worker-pin"
              label="PIN"
              value={pin}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/gu, '').slice(0, 4));
                clearError('pin');
              }}
              error={errors.pin}
              hint="Exactamente 4 dígitos."
              inputMode="numeric"
              maxLength={4}
              autoComplete="new-password"
              required
            />
            <PasswordField
              id="worker-pin-confirmation"
              label="Confirmar PIN"
              value={pinConfirmation}
              onChange={(event) => {
                setPinConfirmation(event.target.value.replace(/\D/gu, '').slice(0, 4));
                clearError('pinConfirmation');
              }}
              error={errors.pinConfirmation}
              inputMode="numeric"
              maxLength={4}
              autoComplete="new-password"
              required
            />
          </>
        ) : null}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear trabajador'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPinModal({ worker, onClose, onSaved }) {
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const pinError = validatePin(pin);
    if (pinError) {
      nextErrors.pin = pinError;
    }
    const confirmationError = validatePinConfirmation(pin, confirmation);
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
      await apiRequest(`/workers/${worker.id}/reset-pin`, {
        method: 'POST',
        body: { pin },
      });
      await onSaved('PIN restablecido. Las sesiones activas del trabajador se cerraron.');
    } catch (error) {
      if (error.fields?.pin) {
        setErrors({ pin: error.fields.pin });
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
      title="Restablecer PIN"
      description={`Asigna un PIN nuevo a ${worker.nombre}. Sus sesiones abiertas se cerrarán y la cuenta se desbloqueará.`}
    >
      {formError ? <Alert className="mb-4">{formError}</Alert> : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <PasswordField
          id="reset-pin"
          label="PIN nuevo"
          value={pin}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/gu, '').slice(0, 4));
            setErrors((current) => ({ ...current, pin: '' }));
          }}
          error={errors.pin}
          hint="Exactamente 4 dígitos."
          inputMode="numeric"
          maxLength={4}
          autoComplete="new-password"
          autoFocus
          required
        />
        <PasswordField
          id="reset-pin-confirmation"
          label="Confirmar PIN nuevo"
          value={confirmation}
          onChange={(event) => {
            setConfirmation(event.target.value.replace(/\D/gu, '').slice(0, 4));
            setErrors((current) => ({ ...current, confirmation: '' }));
          }}
          error={errors.confirmation}
          inputMode="numeric"
          maxLength={4}
          autoComplete="new-password"
          required
        />
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Restableciendo…' : 'Restablecer PIN'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function WorkersPage() {
  const [workers, setWorkers] = useState([]);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [toggleState, setToggleState] = useState(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [toggleError, setToggleError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const fetchWorkers = useCallback(async ({ signal } = {}) => {
    try {
      const data = await apiRequest('/workers', { signal });
      setLoadError('');
      setWorkers(data.workers);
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
    apiRequest('/workers', { signal: controller.signal })
      .then((data) => {
        if (active) {
          setLoadError('');
          setWorkers(data.workers);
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
    await fetchWorkers();
  }

  async function confirmToggle() {
    if (!toggleState) {
      return;
    }
    const { worker } = toggleState;
    const wasActive = worker.activo;
    setToggleBusy(true);
    setToggleError('');
    try {
      await apiRequest(`/workers/${worker.id}`, {
        method: 'PATCH',
        body: { activo: !wasActive },
      });
      const message = wasActive
        ? `Trabajador desactivado. Se cerraron las sesiones de ${worker.nombre}.`
        : `Trabajador reactivado: ${worker.nombre}.`;
      setToggleState(null);
      setNotice(message);
      await fetchWorkers();
    } catch (error) {
      setToggleError(error.message);
    } finally {
      setToggleBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Operación"
        title="Trabajadores"
        description="Administra a las personas que reportan avances desde /campo con su nombre y PIN."
        actions={
          <Button onClick={() => { setNotice(''); setModal({ type: 'create' }); }}>
            Nuevo trabajador
          </Button>
        }
      />

      {notice ? <Alert variant="success" className="mb-5">{notice}</Alert> : null}

      {status === 'loading' ? <PageLoader label="Cargando trabajadores…" /> : null}

      {status === 'error' ? (
        <ErrorPanel
          title="No pudimos cargar los trabajadores"
          message={loadError}
          onRetry={retryLoad}
        />
      ) : null}

      {status === 'ready' && workers.length === 0 ? (
        <EmptyState
          title="Aún no hay trabajadores"
          description="Crea el primer trabajador para poder asignarle casos cuando estén disponibles."
          action={
            <Button onClick={() => setModal({ type: 'create' })}>Crear trabajador</Button>
          }
        />
      ) : null}

      {status === 'ready' && workers.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Nombre</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Estado</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workers.map((worker) => (
                  <tr key={worker.id} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-slate-800">
                      {worker.nombre}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <StatusBadge active={worker.activo} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Editar a ${worker.nombre}`}
                          onClick={() => { setNotice(''); setModal({ type: 'edit', worker }); }}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Restablecer PIN de ${worker.nombre}`}
                          onClick={() => { setNotice(''); setModal({ type: 'pin', worker }); }}
                        >
                          Restablecer PIN
                        </Button>
                        {worker.activo ? (
                          <Button
                            variant="dangerOutline"
                            size="sm"
                            aria-label={`Desactivar a ${worker.nombre}`}
                            onClick={() => {
                              setNotice('');
                              setToggleError('');
                              setToggleState({ worker });
                            }}
                          >
                            Desactivar
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Reactivar a ${worker.nombre}`}
                            onClick={() => {
                              setNotice('');
                              setToggleError('');
                              setToggleState({ worker });
                            }}
                          >
                            Reactivar
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {modal?.type === 'create' ? (
        <WorkerFormModal onClose={() => setModal(null)} onSaved={handleSaved} />
      ) : null}
      {modal?.type === 'edit' ? (
        <WorkerFormModal
          worker={modal.worker}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {modal?.type === 'pin' ? (
        <ResetPinModal
          worker={modal.worker}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toggleState)}
        title={toggleState?.worker.activo ? 'Desactivar trabajador' : 'Reactivar trabajador'}
        description={
          toggleState?.worker.activo ? (
            <>
              <strong className="font-semibold text-slate-800">{toggleState.worker.nombre}</strong>{' '}
              dejará de poder iniciar sesión y sus sesiones abiertas se cerrarán. Podrás
              reactivarlo más adelante.
            </>
          ) : (
            <>
              <strong className="font-semibold text-slate-800">{toggleState?.worker.nombre}</strong>{' '}
              podrá volver a iniciar sesión con su PIN actual.
            </>
          )
        }
        confirmLabel={toggleState?.worker.activo ? 'Desactivar' : 'Reactivar'}
        variant={toggleState?.worker.activo ? 'danger' : 'primary'}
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
