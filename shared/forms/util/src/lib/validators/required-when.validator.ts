import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * `required` while `when` holds; `when` reads the control's siblings through its parent. Blank text counts as
 * missing. Run the control's validation again when those siblings change (`updateValueAndValidity`).
 */
export function requiredWhen(when: (parent: AbstractControl | null) => boolean): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!when(control.parent)) return null;
    const v: unknown = control.value;
    const missing = v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
    return missing ? { required: true } : null;
  };
}
