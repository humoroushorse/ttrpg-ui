import { HttpErrorResponse } from '@angular/common/http';

/**
 * Why registering failed. The first three belong to a field (the page shows them there); the rest to the
 * whole form.
 */
export type RegisterFailure =
  'username-taken' | 'email-taken' | 'weak-password' | 'account-exists' | 'refused' | 'offline' | 'too-many' | 'server';

/** go_auth's error codes; it never passes on Keycloak's own text */
const BY_CODE: Record<string, RegisterFailure> = {
  username_taken: 'username-taken',
  email_taken: 'email-taken',
  weak_password: 'weak-password',
  user_exists: 'account-exists',
  invalid_user: 'refused',
  invalid_request: 'refused',
};

export function registerFailure(error: unknown): RegisterFailure {
  if (!(error instanceof HttpErrorResponse)) return 'server';
  if (error.status === 0) return 'offline';
  if (error.status === 429) return 'too-many';
  const code: unknown = (error.error as { error?: unknown } | null)?.error;
  return (typeof code === 'string' && BY_CODE[code]) || 'server';
}

export const REGISTER_FAILURE_MESSAGES: Record<RegisterFailure, string> = {
  'username-taken': 'That username is taken. Try another.',
  'email-taken': 'An account already uses this email. Log in instead, or use another email.',
  'weak-password': "That password isn't strong enough. Try a longer one.",
  'account-exists': 'An account already uses that username or email. Log in instead, or change them.',
  refused: "The account details weren't accepted. Check them and try again.",
  offline: "Couldn't reach the server. Check your connection and try again.",
  'too-many': 'Too many attempts. Wait a minute, then try again.',
  server: 'Something went wrong on our side, not yours. Try again in a few minutes.',
};
