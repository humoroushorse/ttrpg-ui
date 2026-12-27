import { inject, Injectable } from '@angular/core';
import { IDBPDatabase, openDB } from 'idb';
import { map, Observable } from 'rxjs';
import { SharedTabSyncService } from '@ttrpg-ui/shared/core/data-access';
import { PwaModels } from '@ttrpg-ui/shared/pwa/models';

type Notice = PwaModels.Pwa.IndexedDbNotice;

/**
 * The app's data on this device, in IndexedDB, for any app that provides SHARED_INDEXED_DB (its stores). Every tab
 * shares the database; a write or clear here is a notice to the app's other tabs (SharedTabSyncService), so one
 * showing that data can read it again. Without the token, or where the browser has no IndexedDB (some private windows), it
 * keeps nothing: reads find nothing and writes do nothing.
 */
@Injectable({ providedIn: 'root' })
export class SharedIndexedDb {
  private readonly config = inject(PwaModels.Pwa.SHARED_INDEXED_DB, { optional: true });
  private readonly tabs = inject(SharedTabSyncService);
  private database: Promise<IDBPDatabase | null> | null = null;
  /** what other tabs changed */
  readonly notices: Observable<Notice> = this.tabs
    .on('device-data.changed')
    .pipe(map(({ store, key }) => ({ store, ...(key === undefined ? {} : { key }) })));

  async get<T>(store: string, key: string): Promise<T | undefined> {
    const db = await this.open();
    return db ? ((await db.get(store, key)) as T | undefined) : undefined;
  }

  /** every record in the store; by an index, those with that value */
  async list<T>(store: string, index?: { name: string; value: IDBValidKey }): Promise<T[]> {
    const db = await this.open();
    if (!db) return [];
    return (index ? await db.getAllFromIndex(store, index.name, index.value) : await db.getAll(store)) as T[];
  }

  async put<T>(store: string, record: T): Promise<void> {
    const db = await this.open();
    if (!db) return;
    const key = await db.put(store, record);
    this.tell({ store, key: String(key) });
  }

  async delete(store: string, key: string): Promise<void> {
    const db = await this.open();
    if (!db) return;
    await db.delete(store, key);
    this.tell({ store, key });
  }

  async clear(store: string): Promise<void> {
    const db = await this.open();
    if (!db) return;
    await db.clear(store);
    this.tell({ store });
  }

  /** every store emptied (a sign-out on a shared device) */
  async clearAll(): Promise<void> {
    const db = await this.open();
    if (!db) return;
    const names = [...db.objectStoreNames];
    if (names.length) {
      const tx = db.transaction(names, 'readwrite');
      await Promise.all([...names.map((name) => tx.objectStore(name).clear()), tx.done]);
    }
    this.tell({ store: '' });
  }

  private tell(notice: Notice): void {
    if (this.config) this.tabs.post({ type: 'device-data.changed', ...notice });
  }

  /** opened on first use, creating the stores and indexes the config lists */
  private open(): Promise<IDBPDatabase | null> {
    const config = this.config;
    if (!config || typeof indexedDB === 'undefined') return Promise.resolve(null);
    this.database ??= openDB(config.name, config.version, {
      upgrade(db, _old, _new, tx) {
        for (const store of config.stores) {
          const objects = db.objectStoreNames.contains(store.name)
            ? tx.objectStore(store.name)
            : db.createObjectStore(store.name, { keyPath: store.keyPath });
          for (const index of store.indexes ?? []) {
            if (!objects.indexNames.contains(index.name)) objects.createIndex(index.name, index.keyPath);
          }
        }
      },
    }).catch((error: unknown) => {
      // a private window, or storage turned off: the app works without it
      console.warn('IndexedDB is unavailable; nothing is kept on this device', error);
      return null;
    });
    return this.database;
  }
}
