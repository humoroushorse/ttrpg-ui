import {
  DestroyRef,
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SharedAppEvents } from '@ttrpg-ui/shared/core/data-access';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { SharedLocalStorageService } from './service/data-access/shared-local-storage.service';

/**
 * The app's local storage, under its namespace. When the session ends, what's kept for the user goes; what's the
 * device's (the persistent keys: the theme, where panels sit) stays.
 */
export function provideSharedLocalStorage(config: { namespace: string }): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN, useValue: config },
    provideEnvironmentInitializer(() => {
      const storage = inject(SharedLocalStorageService);
      inject(SharedAppEvents)
        .on('session.ended')
        .pipe(takeUntilDestroyed(inject(DestroyRef)))
        .subscribe(() => storage.clearNamespace());
    }),
  ]);
}
