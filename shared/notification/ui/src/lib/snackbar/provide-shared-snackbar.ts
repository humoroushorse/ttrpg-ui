import {
  EnvironmentProviders,
  inject,
  Injector,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import type { MatSnackBarConfig } from '@angular/material/snack-bar';
import { from, switchMap } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';

export type SnackbarPosition = Pick<MatSnackBarConfig, 'horizontalPosition' | 'verticalPosition'>;
type Options = SharedModels.Notification.SnackbarOptions;

/** Kept, so every snackbar after the first opens at once */
let loading: Promise<typeof import('./shared-snackbar.component')> | null = null;
const load = () => (loading ??= import('./shared-snackbar.component'));

/**
 * The app's snackbars, for its providers: SharedNotificationService opens SharedSnackbarComponent, at `position`
 * (Material's bottom center when left out). Material's snackbar and the component load once the page is idle, not
 * with the app, and still before any snackbar is likely, so one can show while offline
 */
export function provideSharedSnackbar(position: SnackbarPosition = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: SharedModels.Notification.SNACKBAR_OPENER,
      useFactory: () => {
        const injector = inject(Injector);
        return (options: Options) =>
          from(load()).pipe(
            switchMap(({ SharedSnackbarService }) => injector.get(SharedSnackbarService).open(options, position)),
          );
      },
    },
    provideEnvironmentInitializer(() => {
      const prefetch = () => void load();
      if (typeof requestIdleCallback === 'function') requestIdleCallback(prefetch);
      // eslint-disable-next-line no-restricted-globals -- Safari has no requestIdleCallback
      else setTimeout(prefetch);
    }),
  ]);
}
