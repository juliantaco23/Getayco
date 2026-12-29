import { parse, parseId } from '../../lib/validation.js';
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
} from './user.schemas.js';
import * as userService from './user.service.js';

export async function list(request, response) {
  const users = await userService.listUsers();
  response.status(200).json({ users });
}

export async function create(request, response) {
  const input = parse(createUserSchema, request.body);
  const user = await userService.createUser(input);
  response.status(201).json({ user });
}

export async function update(request, response) {
  const id = parseId(request.params.id);
  const input = parse(updateUserSchema, request.body);
  const user = await userService.updateUserActive({
    actorId: request.auth.id,
    targetId: id,
    activo: input.activo,
  });
  response.status(200).json({ user });
}

export async function resetPassword(request, response) {
  const id = parseId(request.params.id);
  const input = parse(resetPasswordSchema, request.body);
  await userService.resetUserPassword({ targetId: id, newPassword: input.new_password });
  response.status(204).end();
}
