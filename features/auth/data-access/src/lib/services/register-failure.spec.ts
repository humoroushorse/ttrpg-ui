import { HttpErrorResponse } from '@angular/common/http';
import { registerFailure } from './register-failure';

const answer = (status: number, code?: string) =>
  new HttpErrorResponse({ status, error: code ? { error: code, message: 'fixed text' } : null });

describe('registerFailure', () => {
  it.each([
    ['username_taken', 409, 'username-taken'],
    ['email_taken', 409, 'email-taken'],
    ['user_exists', 409, 'account-exists'],
    ['weak_password', 400, 'weak-password'],
    ['invalid_user', 400, 'refused'],
    ['invalid_request', 400, 'refused'],
    ['auth_unavailable', 503, 'server'],
    ['registration_failed', 500, 'server'],
  ])('reads go_auth %s (%i) as %s', (code, status, failure) => {
    expect(registerFailure(answer(status, code))).toBe(failure);
  });

  it('reads no answer as offline', () => {
    expect(registerFailure(answer(0))).toBe('offline');
  });

  it('reads 429 as too many attempts', () => {
    expect(registerFailure(answer(429))).toBe('too-many');
  });

  it('reads an unknown code, or no body, as ours', () => {
    expect(registerFailure(answer(400, 'something_new'))).toBe('server');
    expect(registerFailure(answer(502))).toBe('server');
    expect(registerFailure(new Error('not http'))).toBe('server');
  });
});
