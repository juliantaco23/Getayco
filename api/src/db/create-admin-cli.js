import { sequelize } from './sequelize.js';
import { createPrompter } from '../cli/prompt.js';
import { passwordSchema, usernameSchema } from '../modules/auth/auth.schemas.js';
import { createFirstAdmin } from '../modules/users/user.service.js';

function validate(schema, value, label) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`${label}: ${result.error.issues[0].message}`);
  }
  return result.data;
}

async function main() {
  const prompt = createPrompter();
  const rawUsername = await prompt.ask('Usuario administrador: ');
  const username = validate(usernameSchema, rawUsername, 'Usuario');
  const password = validate(passwordSchema, await prompt.askHidden('Contraseña: '), 'Contraseña');
  const confirmation = await prompt.askHidden('Confirmar contraseña: ');
  if (password !== confirmation) {
    throw new Error('Las contraseñas no coinciden.');
  }

  const user = await createFirstAdmin({ username, password });
  console.log(`Administrador creado: ${user.username}`);
}

try {
  await main();
} catch (error) {
  console.error(`Error al crear administrador: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
