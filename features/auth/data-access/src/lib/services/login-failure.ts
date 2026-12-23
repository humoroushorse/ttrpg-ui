import { HttpErrorResponse } from '@angular/common/http';

/** Why signing in failed: something the person can fix (their details, their connection, waiting), or ours */
export type LoginFailure = 'credentials' | 'offline' | 'too-many' | 'server';

/** The kind only: the server's own message (a Keycloak error) isn't for the person signing in */
export function loginFailure(error: unknown): LoginFailure {
  if (!(error instanceof HttpErrorResponse)) return 'server';
  // go_auth answers a wrong username or password with 401, missing ones with 400
  if (error.status === 400 || error.status === 401) return 'credentials';
  // no response at all: offline, or the server is down
  if (error.status === 0) return 'offline';
  if (error.status === 429) return 'too-many';
  return 'server';
}

export const LOGIN_FAILURE_MESSAGES: Record<LoginFailure, string> = {
  credentials: "That username and password don't match an account. Check them and try again.",
  offline: "Couldn't reach the server. Check your connection and try again.",
  'too-many': 'Too many attempts. Wait a minute, then try again.',
  server: 'Something went wrong on our side, not yours. Try again in a few minutes.',
};
