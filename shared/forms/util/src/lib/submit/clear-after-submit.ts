import { AbstractControl, FormGroup, FormGroupDirective } from '@angular/forms';

/**
 * After a submit that went through: puts `fields` back to their initial values and keeps the others, without
 * showing the cleared fields' errors. Clearing a control on its own (`control.reset()`) leaves the form
 * submitted, and Material shows the error of every invalid field in a submitted form, touched or not.
 *
 *     <form #formDir="ngForm" [formGroup]="form" (ngSubmit)="onAdd(formDir)">
 *     clearAfterSubmit(formDir, this.form, ['name']);
 */
export function clearAfterSubmit<T extends { [K in keyof T]: AbstractControl }>(
  directive: FormGroupDirective,
  form: FormGroup<T>,
  fields: readonly (keyof T & string)[],
): void {
  const kept: Record<string, unknown> = { ...form.getRawValue() };
  for (const name of fields) delete kept[name];
  // a control missing from the value goes back to its initial value (null unless nonNullable); no
  // valueChanges, so nothing that follows a field (a condition's polarity) runs again
  directive.resetForm(kept, { emitEvent: false });
}
