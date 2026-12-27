import { ApplicationRef, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { exhaustMap, filter, first, fromEvent, merge, timer } from 'rxjs';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { PwaModels } from '@ttrpg-ui/shared/pwa/models';

/**
 * The app as an installed web app: whether the browser is online, and its service worker's new versions. A new
 * version is said in a snackbar that stays until dismissed, with Reload (dismissed, the next fresh open runs it
 * anyway); a worker that can't go on (its cache broke) says so with Reload. Started by provideSharedPwa.
 */
@Injectable({ providedIn: 'root' })
export class SharedPwaService {
  // none without provideSharedPwa (another app, a test)
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly notifications = inject(SharedNotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appRef = inject(ApplicationRef);
  private readonly config = inject(PwaModels.Pwa.SHARED_PWA_CONFIG, { optional: true });
  private readonly onlineNow = signal(typeof navigator === 'undefined' || navigator.onLine);
  /** the browser's own idea: false means no network at all, true doesn't promise the server answers */
  readonly online = this.onlineNow.asReadonly();
  private started = false;

  /** once, at start-up */
  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    merge(fromEvent(window, 'online'), fromEvent(window, 'offline'))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onlineNow.set(navigator.onLine));
    const updates = this.updates;
    if (!updates?.isEnabled) return;
    updates.versionUpdates
      .pipe(
        filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.tellNewVersion());
    updates.unrecoverable.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.tellBroken());
    // asked once the app has settled, then every so often while it's open
    const every = this.config?.updateEveryMs ?? 6 * 60 * 60 * 1000;
    this.appRef.isStable
      .pipe(
        first((stable) => stable),
        exhaustMap(() => timer(0, every)),
        exhaustMap(() => updates.checkForUpdate().catch(() => false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private tellNewVersion(): void {
    this.notifications
      .open({
        title: 'A new version is ready',
        message: 'Reload to use it.',
        state: 'info',
        actions: [{ label: 'Reload' }],
        duration: 'until-dismissed',
      })
      .subscribe((action) => action === 'Reload' && document.location.reload());
  }

  private tellBroken(): void {
    this.notifications
      .open({
        title: 'This page needs a reload',
        message: 'Its saved copy of the app broke. Reload to keep working.',
        state: 'error',
        actions: [{ label: 'Reload' }],
        duration: 'until-dismissed',
      })
      .subscribe((action) => action === 'Reload' && document.location.reload());
  }
}
