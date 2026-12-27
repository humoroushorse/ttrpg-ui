import {
  DestroyRef,
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  provideEnvironmentInitializer,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { provideServiceWorker } from '@angular/service-worker';
import { SharedAppEvents } from '@ttrpg-ui/shared/core/data-access';
import { PwaModels } from '@ttrpg-ui/shared/pwa/models';
import { SharedIndexedDb } from './services/indexed-db.service';
import { SharedPwaService } from './services/pwa.service';

/**
 * The app as an installed web app: its service worker (registered once the app is stable, or after 30 seconds), new
 * versions offered with Reload, the online signal, and with indexedDb the app's data kept on the device
 * (SharedIndexedDb), emptied when the session ends. Push notifications would go through the same worker.
 */
export function provideSharedPwa(options: {
  enabled: boolean;
  script?: string;
  updateEveryMs?: number;
  indexedDb?: PwaModels.Pwa.IndexedDbConfig;
}): EnvironmentProviders {
  const config: PwaModels.Pwa.PwaConfig = {
    script: options.script ?? 'ngsw-worker.js',
    enabled: options.enabled,
    updateEveryMs: options.updateEveryMs ?? 6 * 60 * 60 * 1000,
  };
  return makeEnvironmentProviders([
    provideServiceWorker(config.script, { enabled: config.enabled, registrationStrategy: 'registerWhenStable:30000' }),
    { provide: PwaModels.Pwa.SHARED_PWA_CONFIG, useValue: config },
    ...(options.indexedDb
      ? [
          { provide: PwaModels.Pwa.SHARED_INDEXED_DB, useValue: options.indexedDb },
          // the data is the user's: a sign-out on a shared device leaves none of it behind
          provideEnvironmentInitializer(() => {
            const deviceData = inject(SharedIndexedDb);
            inject(SharedAppEvents)
              .on('session.ended')
              .pipe(takeUntilDestroyed(inject(DestroyRef)))
              .subscribe(() => void deviceData.clearAll());
          }),
        ]
      : []),
    provideAppInitializer(() => inject(SharedPwaService).start()),
  ]);
}
