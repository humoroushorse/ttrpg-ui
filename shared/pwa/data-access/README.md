# shared-pwa-data-access

The app as an installed web app, for any app here:

- `provideSharedPwa({ enabled, indexedDb })` in the app's config: the service worker (`ngsw-worker.js`, its config
  the app's `ngsw-config.json`), new versions offered with Reload, and the online signal.
- `SharedPwaService.online`: false while the browser has no network.
- `SharedIndexedDb`: the app's data on this device, in the stores `indexedDb` lists (`SHARED_INDEXED_DB`); `get`,
  `list`, `put`, `delete`, `clear`, `clearAll`, and `notices` from the app's other tabs.

- Import: `@ttrpg-ui/shared/pwa/data-access`
