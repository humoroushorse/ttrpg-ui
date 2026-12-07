import { ReadonlyFieldState } from '@angular/forms/signals';

/**
 * A Signal Forms `onInvalid`: focuses the invalid field that comes first on the page. `submit()` has already
 * marked every field touched, so their errors show.
 *
 *     form(model, schema, { submission: { action, onInvalid: focusFirstInvalid } });
 */
export function focusFirstInvalid(form: () => Pick<ReadonlyFieldState<unknown>, 'errorSummary'>): void {
  let first: { state: ReadonlyFieldState<unknown>; element: HTMLElement } | null = null;
  for (const error of form().errorSummary()) {
    const state = error.fieldTree();
    for (const binding of state.formFieldBindings()) {
      const element = binding.element;
      if (!first || element.compareDocumentPosition(first.element) & Node.DOCUMENT_POSITION_FOLLOWING) {
        first = { state, element };
      }
    }
  }
  first?.state.focusBoundControl();
}
