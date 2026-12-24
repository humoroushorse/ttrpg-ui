import { TestBed } from '@angular/core/testing';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { SharedTabMessage, SharedTabSyncService } from './shared-tab-sync.service';

describe('SharedTabSyncService', () => {
  // stands in for another tab: same channel name, its own BroadcastChannel
  let other: BroadcastChannel;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN, useValue: { namespace: 'test' } }],
    });
    other = new BroadcastChannel('test.tabs');
  });

  afterEach(() => other.close());

  it("hears another tab's messages, by type", async () => {
    const tabs = TestBed.inject(SharedTabSyncService);
    const heard = new Promise<SharedTabMessage>((resolve) => tabs.on('theme.changed').subscribe(resolve));
    other.postMessage({ type: 'auth.refreshed' });
    other.postMessage({ type: 'theme.changed' });
    expect(await heard).toEqual({ type: 'theme.changed' });
  });

  it('tells the other tabs', async () => {
    const tabs = TestBed.inject(SharedTabSyncService);
    const heard = new Promise<unknown>((resolve) => other.addEventListener('message', (e) => resolve(e.data)));
    tabs.post({ type: 'auth.signed-out' });
    expect(await heard).toEqual({ type: 'auth.signed-out' });
  });

  it('says when the tab is back in view, so what it missed can be read again', () => {
    const tabs = TestBed.inject(SharedTabSyncService);
    let back = 0;
    tabs.shown().subscribe(() => back++);
    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('resume'));
    expect(back).toBe(2);
  });

  it('ignores messages it doesn’t know', async () => {
    const tabs = TestBed.inject(SharedTabSyncService);
    const seen: unknown[] = [];
    const all = ['auth.signed-in', 'auth.signed-out', 'auth.refreshed', 'theme.changed'] as const;
    for (const type of all) tabs.on(type).subscribe((m) => seen.push(m));
    other.postMessage('nonsense');
    other.postMessage({ type: 'auth.everyone-is-admin' });
    other.postMessage({ type: 'auth.signed-in' });
    // the channel delivers in order: once the last arrives, the two before it were dropped or not
    await vi.waitFor(() => expect(seen).toEqual([{ type: 'auth.signed-in' }]));
  });
});
