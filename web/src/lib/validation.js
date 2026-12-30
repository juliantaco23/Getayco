export function validateUsername(value) {
  const username = value.trim();
  if (!username) {
    return 'El usuario es obligatorio.';
  }
  if (username.length < 3) {
    return 'El usuario debe tener al menos 3 caracteres.';
  }
  if (username.length > 100) {
    return 'El usuario no puede superar 100 caracteres.';
  }
  if (!/^[a-zA-Z0-9._-]+$/u.test(username)) {
    return 'El usuario solo admite letras, números, punto, guion y guion bajo.';
  }
  return '';
}

export function validatePassword(value) {
  if (!value) {
    return 'La contraseña es obligatoria.';
  }
  if (value.length < 12) {
    return 'La contraseña debe tener al menos 12 caracteres.';
  }
  if (value.length > 128) {
    return 'La contraseña no puede superar 128 caracteres.';
  }
  return '';
}

export function validatePasswordConfirmation(password, confirmation) {
  if (!confirmation) {
    return 'Confirma la contraseña.';
  }
  if (password !== confirmation) {
    return 'Las contraseñas no coinciden.';
  }
  return '';
}

export function validateWorkerName(value) {
  const name = value.trim();
  if (!name) {
    return 'El nombre es obligatorio.';
  }
  if (name.length > 150) {
    return 'El nombre no puede superar 150 caracteres.';
  }
  return '';
}

export function validatePin(value) {
  if (!/^\d{4}$/u.test(value)) {
    return 'El PIN debe tener exactamente 4 dígitos.';
  }
  return '';
}

export function validatePinConfirmation(pin, confirmation) {
  if (!/^\d{4}$/u.test(confirmation)) {
    return 'Confirma el PIN con sus 4 dígitos.';
  }
  if (pin !== confirmation) {
    return 'Los PIN no coinciden.';
  }
  return '';
}

export function fieldErrorsFrom(error, fieldNames) {
  const result = {};
  if (!error?.fields) {
    return result;
  }
  for (const name of fieldNames) {
    const value = error.fields[name];
    if (typeof value === 'string') {
      result[name] = value;
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
      result[name] = value[0];
    }
  }
  return result;
}
