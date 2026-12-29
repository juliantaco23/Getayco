import { parse } from '../../lib/validation.js';
import {
  changePasswordSchema,
  userLoginSchema,
  workerLoginSchema,
} from './auth.schemas.js';
import * as authService from './auth.service.js';
import { clearSessionCookie, setSessionCookie } from './auth.middleware.js';

export async function login(request, response) {
  const input = parse(userLoginSchema, request.body);
  const result = await authService.loginUser({ ...input, ip: request.ip });
  setSessionCookie(response, result.token, result.expiresAt);
  response.status(200).json(result.body);
}

export async function workerLogin(request, response) {
  const input = parse(workerLoginSchema, request.body);
  const result = await authService.loginWorker({ ...input, ip: request.ip });
  setSessionCookie(response, result.token, result.expiresAt);
  response.status(200).json(result.body);
}

export async function logout(request, response) {
  await authService.logout(request.auth?.sessionId ?? null);
  clearSessionCookie(response);
  response.status(204).end();
}

export function me(request, response) {
  response.status(200).json(authService.currentIdentity(request.auth));
}

export async function changePassword(request, response) {
  const input = parse(changePasswordSchema, request.body);
  await authService.changePassword({
    userId: request.auth.id,
    sessionId: request.auth.sessionId,
    currentPassword: input.current_password,
    newPassword: input.new_password,
  });
  response.status(204).end();
}
