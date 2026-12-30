import { useState } from 'react';
import Button from '../components/Button.jsx';
import { Alert } from '../components/Feedback.jsx';
import { PasswordField } from '../components/FormControls.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { apiRequest } from '../lib/api.js';
import {
  fieldErrorsFrom,
  validatePassword,
  validatePasswordConfirmation,
} from '../lib/validation.js';

export default function ChangePasswordPage() {
  const [values, setValues] = useState({
    current: '',
    next: '',
    confirmation: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setFormError('');
    setSuccess('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSuccess('');
    const nextErrors = {};
    if (!values.current) {
      nextErrors.current = 'La contraseña actual es obligatoria.';
    }
    const nextError = validatePassword(values.next);
    if (nextError) {
      nextErrors.next = nextError;
    }
    const confirmationError = validatePasswordConfirmation(values.next, values.confirmation);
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
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: {
          current_password: values.current,
          new_password: values.next,
        },
      });
      setValues({ current: '', next: '', confirmation: '' });
      setSuccess('Contraseña actualizada. Las demás sesiones abiertas se cerraron.');
    } catch (error) {
      if (error.code === 'INVALID_CURRENT_PASSWORD') {
        setErrors((current) => ({
          ...current,
          current: 'La contraseña actual no es correcta.',
        }));
      } else {
        const fieldErrors = fieldErrorsFrom(error, ['current_password', 'new_password']);
        const mapped = {};
        if (fieldErrors.current_password) {
          mapped.current = fieldErrors.current_password;
        }
        if (fieldErrors.new_password) {
          mapped.next = fieldErrors.new_password;
        }
        if (Object.keys(mapped).length > 0) {
          setErrors(mapped);
        } else {
          setFormError(error.message);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        eyebrow="Cuenta"
        title="Cambiar mi contraseña"
        description="Actualiza la contraseña con la que ingresas al panel. Debe tener entre 12 y 128 caracteres."
      />

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {success ? (
          <Alert variant="success" className="mb-5">
            {success}
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="error" className="mb-5">
            {formError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <PasswordField
            id="current-password"
            label="Contraseña actual"
            name="current-password"
            value={values.current}
            onChange={(event) => update('current', event.target.value)}
            error={errors.current}
            autoComplete="current-password"
            required
          />
          <PasswordField
            id="new-password"
            label="Nueva contraseña"
            name="new-password"
            value={values.next}
            onChange={(event) => update('next', event.target.value)}
            error={errors.next}
            hint="Entre 12 y 128 caracteres."
            autoComplete="new-password"
            required
          />
          <PasswordField
            id="confirm-password"
            label="Confirmar nueva contraseña"
            name="confirm-password"
            value={values.confirmation}
            onChange={(event) => update('confirmation', event.target.value)}
            error={errors.confirmation}
            autoComplete="new-password"
            required
          />
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? 'Actualizando…' : 'Actualizar contraseña'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
