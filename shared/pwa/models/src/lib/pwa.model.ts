import { InjectionToken } from '@angular/core';

/** One IndexedDB store an app keeps: its records' key (a property of each record) and the indexes it reads by */
export interface IndexedDbStore {
  name: string;
  keyPath: string;
  indexes?: { name: string; keyPath: string }[];
}

/**
 * An app's IndexedDB (SharedIndexedDb): its name, and its stores. Raise the version when a store or an index is added;
 * the stores and indexes listed are created then, and nothing is removed.
 */
export interface IndexedDbConfig {
  name: string;
  version: number;
  stores: IndexedDbStore[];
}

/** Provided by each app that keeps data on the device; without it, SharedIndexedDb keeps nothing */
export const SHARED_INDEXED_DB = new InjectionToken<IndexedDbConfig>('Shared IndexedDB');

/** What another tab changed: one record (key), a whole store, or everything (a sign-out) */
export interface IndexedDbNotice {
  /** empty: every store */
  store: string;
  /** a record's key; empty: the whole store */
  key?: string;
}

/** The service worker, for provideSharedPwa */
export interface PwaConfig {
  /** the worker the build writes (ngsw-worker.js, next to index.html) */
  script: string;
  /** off in development builds, where there's no worker */
  enabled: boolean;
  /** how often an open app asks for a new version */
  updateEveryMs: number;
}

/** provideSharedPwa's settings */
export const SHARED_PWA_CONFIG = new InjectionToken<PwaConfig>('Shared PWA');
