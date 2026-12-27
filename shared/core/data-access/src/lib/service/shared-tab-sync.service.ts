import { DestroyRef, inject, Injectable, PLATFORM_ID } from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { filter, Observable, Subject } from 'rxjs';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';

/**
 * What one tab tells the app's other tabs. Only that something changed: the state itself stays where
 * it lives (the session in cookies and storage, the theme in storage), and each tab reads it from there.
 * Nothing secret goes over the channel.
 */
export type SharedTabMessage =
  | { type: 'auth.signed-in' }
  | { type: 'auth.signed-out' }
  | { type: 'auth.refreshed' }
  | { type: 'theme.changed' }
  /** data kept on the device changed (SharedIndexedDb): one record, a store (no key), or every store (no store) */
  | { type: 'device-data.changed'; store: string; key?: string };

export type SharedTabMessageType = SharedTabMessage['type'];

const TYPES: readonly SharedTabMessageType[] = [
  'auth.signed-in',
  'auth.signed-out',
  'auth.refreshed',
  'theme.changed',
  'device-data.changed',
];

function isTabMessage(data: unknown): data is SharedTabMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    TYPES.includes((data as { type?: SharedTabMessageType }).type as SharedTabMessageType)
  );
}

/**
 * The app's tabs, over a BroadcastChannel named after the storage namespace: tabs that share the
 * stored session and theme share the channel. A tab doesn't hear its own messages, so a receiver that
 * applies a change never posts it again. Nothing happens outside a browser (server rendering).
 */
@Injectable({ providedIn: 'root' })
export class SharedTabSyncService {
  private readonly channel: BroadcastChannel | null;
  private readonly incoming = new Subject<SharedTabMessage>();
  private readonly back = new Subject<void>();
  constructor() {
    const browser = isPlatformBrowser(inject(PLATFORM_ID)) && typeof BroadcastChannel !== 'undefined';
    const name = `${inject(SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN).namespace}.tabs`;
    this.channel = browser ? new BroadcastChannel(name) : null;
    this.channel?.addEventListener('message', (e: MessageEvent<unknown>) => {
      if (isTabMessage(e.data)) this.incoming.next(e.data);
    });
    // a tab in the background for long may miss messages (the browser pauses or drops them): it says when it's back
    const document = inject(DOCUMENT);
    const shown = () => this.back.next();
    const visible = () => document.visibilityState === 'visible' && shown();
    // removed by hand: zone.js can't take a listener's abort signal
    if (browser) {
      document.addEventListener('visibilitychange', visible);
      // from the back-forward cache, or a frozen tab woken
      document.defaultView?.addEventListener('pageshow', shown);
      document.addEventListener('resume', shown);
    }
    inject(DestroyRef).onDestroy(() => {
      this.channel?.close();
      document.removeEventListener('visibilitychange', visible);
      document.defaultView?.removeEventListener('pageshow', shown);
      document.removeEventListener('resume', shown);
      this.incoming.complete();
      this.back.complete();
    });
  }

  /**
   * The tab is in view again (after being hidden, restored from the back-forward cache, or woken): what it missed
   * meanwhile, a listener reads from where the state lives
   */
  shown(): Observable<void> {
    return this.back.asObservable();
  }

  /** Tells the other tabs */
  post(message: SharedTabMessage): void {
    this.channel?.postMessage(message);
  }

  /** What the other tabs say, of one type */
  on<T extends SharedTabMessageType>(type: T): Observable<Extract<SharedTabMessage, { type: T }>> {
    return this.incoming.pipe(filter((m): m is Extract<SharedTabMessage, { type: T }> => m.type === type));
  }
}
