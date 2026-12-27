import { TestBed } from '@angular/core/testing';
import { SharedAppEvents } from '@ttrpg-ui/shared/core/data-access';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { provideSharedPwa } from './provide-shared-pwa';
import { SharedIndexedDb } from './services/indexed-db.service';

const indexedDb = { name: 'test', version: 1, stores: [{ name: 'things', keyPath: 'id' }] };

function setUp(withStores: boolean) {
  const clearAll = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      provideSharedPwa({ enabled: false, ...(withStores ? { indexedDb } : {}) }),
      { provide: SharedIndexedDb, useValue: { clearAll } },
      // SharedTabSyncService (SharedAppEvents' neighbour) names its channel after the namespace
      { provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN, useValue: { namespace: 'test' } },
    ],
  });
  return { clearAll, events: TestBed.inject(SharedAppEvents) };
}

describe('provideSharedPwa', () => {
  it("empties the device's data when the session ends", () => {
    const { clearAll, events } = setUp(true);
    events.publish({ type: 'session.ended' });
    expect(clearAll).toHaveBeenCalledTimes(1);
  });

  it('leaves it alone for an app that keeps none', () => {
    const { clearAll, events } = setUp(false);
    events.publish({ type: 'session.ended' });
    expect(clearAll).not.toHaveBeenCalled();
  });
});
