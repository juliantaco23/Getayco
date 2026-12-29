import { sequelize } from './sequelize.js';
import { createPrompter } from '../cli/prompt.js';
import { passwordSchema } from '../modules/auth/auth.schemas.js';
import { recoverAdmin } from '../modules/users/user.service.js';

function validatePassword(value) {
  const result = passwordSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Contraseña: ${result.error.issues[0].message}`);
  }
  return result.data;
}

async function main() {
  const prompt = createPrompter();
  const username = await prompt.ask('Usuario administrador a recuperar: ');
  const newPassword = validatePassword(await prompt.askHidden('Nueva contraseña: '));
  const confirmation = await prompt.askHidden('Confirmar nueva contraseña: ');
  if (newPassword !== confirmation) {
    throw new Error('Las contraseñas no coinciden.');
  }

  const user = await recoverAdmin({ username, newPassword });
  console.log(`Contraseña restablecida y bloqueo limpiado para: ${user.username}`);
}

try {
  await main();
} catch (error) {
  console.error(`Error al recuperar administrador: ${error.message}`);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
