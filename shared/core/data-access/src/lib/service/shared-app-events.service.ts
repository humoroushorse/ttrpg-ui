import { DestroyRef, inject, Injectable } from '@angular/core';
import { filter, Observable, Subject } from 'rxjs';

/**
 * What happened in this tab that other parts of the app may act on. The publisher doesn't know who listens:
 * auth says the session ended, and whatever keeps data for the user (device data, caches) clears its own.
 */
export type SharedAppEvent = { type: 'session.ended' };
export type SharedAppEventType = SharedAppEvent['type'];

/**
 * Publish and subscribe inside one tab. Other tabs aren't told: SharedTabSyncService does that, and each tab
 * publishes here when it hears (auth ends the session in every tab on 'auth.signed-out').
 */
@Injectable({ providedIn: 'root' })
export class SharedAppEvents {
  private readonly events = new Subject<SharedAppEvent>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.events.complete());
  }

  publish(event: SharedAppEvent): void {
    this.events.next(event);
  }

  on<T extends SharedAppEventType>(type: T): Observable<Extract<SharedAppEvent, { type: T }>> {
    return this.events.pipe(filter((event): event is Extract<SharedAppEvent, { type: T }> => event.type === type));
  }
}
