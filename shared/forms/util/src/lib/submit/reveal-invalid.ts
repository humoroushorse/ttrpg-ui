import { AbstractControl } from '@angular/forms';

/**
 * For a submit button that stays enabled: when the form is invalid, shows every field's error (marks them
 * touched) and focuses the first invalid field inside `root`. Returns whether it was invalid, so the caller
 * stops there.
 */
export function revealInvalid(form: AbstractControl, root: HTMLElement): boolean {
  if (form.valid) return false;
  form.markAllAsTouched();
  // Angular sets ng-invalid on each control's element as soon as it's invalid, and on its groups' too: the
  // first one that takes focus is the field (an input, a mat-select)
  const fields = 'input.ng-invalid, textarea.ng-invalid, select.ng-invalid, [tabindex].ng-invalid';
  root.querySelector<HTMLElement>(fields)?.focus();
  return true;
}
