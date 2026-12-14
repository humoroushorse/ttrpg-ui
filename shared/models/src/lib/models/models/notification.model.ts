import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

/** A snackbar's kind, shown as a colored strip; undefined: plain */
export type SnackbarState = 'info' | 'success' | 'warning' | 'error';

export interface SnackbarAction {
  label: string;
}

type SnackbarText = { title: string; message?: string } | { title?: string; message: string };

export type SnackbarOptions = SnackbarText & {
  /** The strip alone doesn't say it, so the text must ("Couldn't save: ...") */
  state?: SnackbarState;
  /** A title or two actions stack the snackbar: text, then the actions */
  actions?: readonly [SnackbarAction] | readonly [SnackbarAction, SnackbarAction];
  /** In ms. Undefined: 5 s, or until dismissed when it has an action or is an error */
  duration?: number | 'until-dismissed';
};

/** The label of the action used; null: dismissed, timed out, or replaced by a newer one */
export type SnackbarResult = string | null;

export type SnackbarOpener = (options: SnackbarOptions) => Observable<SnackbarResult>;

/** Opens the app's snackbar; provideSharedSnackbar() (shared/notification/ui) provides it */
export const SNACKBAR_OPENER = new InjectionToken<SnackbarOpener>('SNACKBAR_OPENER');

export const SNACKBAR_DEFAULT_MS = 5000;

/** Material's duration: 0 stays until dismissed */
export function snackbarDurationMs(options: SnackbarOptions): number {
  if (options.duration === 'until-dismissed') return 0;
  if (options.duration !== undefined) return options.duration;
  return options.actions?.length || options.state === 'error' ? 0 : SNACKBAR_DEFAULT_MS;
}
