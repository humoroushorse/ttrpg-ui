import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  signalStoreFeature,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { Observable, retry, Subject, Subscription, throwError, timer } from 'rxjs';
import {
  Cell,
  isVttError,
  VTT_TRANSPORT,
  VttCommand,
  VttEvent,
  VttPing,
  VttRole,
  VttScene,
  VttSystemEvent,
  VttSystemFeed,
  VttTableLoad,
  VttToken,
  VttToolId,
  VttTransport,
} from '@ttrpg-ui/shared/vtt/models';
import { newId, sameCell } from '@ttrpg-ui/shared/vtt/util';
import { VTT_FRAME } from './frame';

/** idle: nothing opened; loading: the first load; ready: showing (also while reloading); gone: ended */
export type VttTableStatus = 'idle' | 'loading' | 'ready' | 'gone';

export interface VttNotice {
  /** increasing, so the same text twice still shows twice */
  id: number;
  text: string;
}

/** A move shown before the server confirmed it */
export interface VttPendingMove {
  cell: Cell;
  /** which of this tab's moves of the token it is; only the newest counts */
  ticket: number;
  /** the event's seq once the server answered; the move is dropped when the stream reaches it */
  seq: number | null;
}

export interface VttTableState<TData = unknown> {
  tableId: string | null;
  /** The scene asked for (a GM preparing one); null follows the viewer's current scene */
  requestedSceneId: string | null;
  status: VttTableStatus;
  goneReason: string | null;
  userId: string | null;
  role: VttRole | null;
  activeSceneId: string | null;
  /** GMs: members moved off the active scene (user id → scene id); everyone else follows the active one */
  memberScenes: ReadonlyMap<string, string>;
  scene: VttScene | null;
  /** As the server last told us; `tokens` adds the moves still in flight */
  serverTokens: ReadonlyMap<string, VttToken<TData>>;
  moves: ReadonlyMap<string, VttPendingMove>;
  seq: number;
  /** Whether the stream is up; false while a reconnect waits */
  live: boolean;
  selectedId: string | null;
  tool: VttToolId;
  /** The last few pings, newest last */
  pings: readonly VttPing[];
  notice: VttNotice | null;
}

const KEEP_PINGS = 20;
/** pings that waited longer than this (a hidden tab) aren't drawn */
const PING_STALE_MS = 3000;
/** the server allows 10 at once, then 5 a second; one every 250 ms never runs out */
const PING_GAP_MS = 250;
/** a hidden tab holding more than this many events reloads instead of applying them */
const MAX_QUEUED = 5000;
const RETRY_CAP_MS = 30_000;

function initialState<TData>(): VttTableState<TData> {
  return {
    tableId: null,
    requestedSceneId: null,
    status: 'idle',
    goneReason: null,
    userId: null,
    role: null,
    activeSceneId: null,
    memberScenes: new Map(),
    scene: null,
    serverTokens: new Map(),
    moves: new Map(),
    seq: 0,
    live: false,
    selectedId: null,
    tool: 'select',
    pings: [],
    notice: null,
  };
}

function withEntry<K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> {
  return new Map(map).set(key, value);
}

function without<K, V>(map: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> {
  const next = new Map(map);
  next.delete(key);
  return next;
}

/** Network failures and an overloaded or restarting server are worth another try; the rest aren't */
function retryable(error: unknown): boolean {
  return (
    !isVttError(error) || error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504
  );
}

function moveError(error: unknown): string {
  if (!isVttError(error) || error.status === 0 || error.status >= 500)
    return "The move didn't reach the table. Try again.";
  if (error.status === 404) return 'That token is no longer on this scene.';
  return error.message || "That token can't go there.";
}

/**
 * The table: one scene, its tokens, the viewer's selection and tool. It loads through `VTT_TRANSPORT`,
 * applies the stream's events once per frame, shows moves before the server confirms them, and
 * reconnects by loading again. A game adds its own state with another feature after this one, fed by
 * `systemFeed`:
 *
 *     signalStore(withVttTable<DndTokenData>(), withDndTable())
 */
export function withVttTable<TData = unknown>() {
  return signalStoreFeature(
    withState<VttTableState<TData>>(initialState<TData>()),
    withProps(() => {
      const feed = new Subject<VttSystemFeed>();
      return { _feed: feed, systemFeed: feed.asObservable() as Observable<VttSystemFeed> };
    }),
    withComputed((store) => {
      const tokens = computed<ReadonlyMap<string, VttToken<TData>>>(() => {
        const server = store.serverTokens();
        const moves = store.moves();
        if (moves.size === 0) return server;
        const shown = new Map(server);
        for (const [id, move] of moves) {
          const token = shown.get(id);
          if (token) shown.set(id, { ...token, cell: move.cell });
        }
        return shown;
      });
      return {
        /** What to draw: the server's tokens, with this tab's moves still in flight */
        tokens,
        selected: computed(() => {
          const id = store.selectedId();
          return id === null ? null : (tokens().get(id) ?? null);
        }),
      };
    }),
    withMethods((store) => {
      const transport = inject(VTT_TRANSPORT) as VttTransport<TData>;
      const frame = inject(VTT_FRAME);
      let loading: Subscription | null = null;
      let stream: Subscription | null = null;
      let commands = new Subscription();
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let failures = 0;
      let queue: { event: VttEvent<TData>; at: number }[] = [];
      let scheduled = false;
      let cancelFrame: (() => void) | null = null;
      let tickets = 0;
      let pingIds = 0;
      let noticeIds = 0;
      let lastPingAt = -Infinity;

      const say = (text: string) => patchState(store, { notice: { id: ++noticeIds, text } });

      const stop = () => {
        loading?.unsubscribe();
        stream?.unsubscribe();
        loading = stream = null;
        if (retryTimer !== null) clearTimeout(retryTimer);
        retryTimer = null;
        cancelFrame?.();
        cancelFrame = null;
        scheduled = false;
        queue = [];
      };

      const end = (reason: string) => {
        stop();
        patchState(store, { status: 'gone', goneReason: reason, live: false });
      };

      // full jitter, so tabs that dropped together don't come back together
      const retryLater = () => {
        if (retryTimer !== null) clearTimeout(retryTimer);
        const cap = Math.min(RETRY_CAP_MS, 1000 * 2 ** failures);
        failures++;
        retryTimer = setTimeout(load, 500 + Math.random() * cap);
      };

      const applyLoad = (table: VttTableLoad<TData>) => {
        const serverTokens = new Map(table.tokens.map((t) => [t.id, t]));
        const moves = new Map(
          [...store.moves()].filter(([id, m]) => serverTokens.has(id) && (m.seq === null || m.seq > table.seq)),
        );
        const sameScene = store.scene()?.id === table.scene?.id;
        const selectedId = store.selectedId();
        patchState(store, {
          status: 'ready',
          userId: table.userId,
          role: table.role,
          activeSceneId: table.activeSceneId,
          memberScenes: new Map((table.memberScenes ?? []).map((m) => [m.userId, m.sceneId])),
          scene: table.scene,
          serverTokens,
          moves,
          seq: table.seq,
          selectedId: selectedId !== null && serverTokens.has(selectedId) ? selectedId : null,
          pings: sameScene ? store.pings() : [],
        });
        store._feed.next({ type: 'load', seq: table.seq, system: table.system ?? null });
      };

      const apply = (batch: { event: VttEvent<TData>; at: number }[]) => {
        const userId = store.userId();
        const now = Date.now();
        let scene = store.scene();
        let serverTokens = store.serverTokens();
        let copied = false;
        const edit = () => {
          if (!copied) {
            serverTokens = new Map(serverTokens);
            copied = true;
          }
          return serverTokens as Map<string, VttToken<TData>>;
        };
        let seq = store.seq();
        let activeSceneId = store.activeSceneId();
        let memberScenes = store.memberScenes();
        let requestedSceneId = store.requestedSceneId();
        let reload = false;
        let notice: string | null = null;
        const pings: VttPing[] = [];
        const system: VttSystemEvent[] = [];

        for (const { event: e, at } of batch) {
          if (e.seq !== null) {
            if (e.seq <= seq) continue; // replayed, or already in a load
            seq = e.seq;
          }
          switch (e.type) {
            case 'token.added':
            case 'token.updated':
              if (scene && e.token.sceneId === scene.id) edit().set(e.token.id, e.token);
              break;
            case 'token.moved': {
              const token = serverTokens.get(e.tokenId);
              if (token) edit().set(token.id, { ...token, cell: e.cell });
              break;
            }
            case 'token.removed':
              if (serverTokens.has(e.tokenId)) edit().delete(e.tokenId);
              break;
            case 'token.can_move':
              for (const change of e.changes) {
                const token = serverTokens.get(change.tokenId);
                if (token && token.canMove !== change.canMove)
                  edit().set(token.id, { ...token, canMove: change.canMove });
              }
              break;
            case 'scene.updated':
              if (scene && e.scene.id === scene.id) scene = e.scene;
              break;
            case 'scene.activated':
              activeSceneId = e.activeSceneId;
              // it brings everyone together again
              if (memberScenes.size) memberScenes = new Map();
              // players go where they're sent; a GM follows unless they opened a scene themselves
              if (store.role() !== 'gm' || requestedSceneId === null) reload = true;
              break;
            case 'scene.trashed':
              if (scene && e.sceneIds.includes(scene.id)) {
                requestedSceneId = null;
                reload = true;
                notice = 'This scene was deleted.';
              }
              break;
            case 'scene.reset':
              if (scene && e.sceneId === scene.id) {
                reload = true;
                notice = 'The scene was reset.';
              }
              break;
            case 'member.moved':
              if (e.userId === userId) reload = true;
              else if (e.toSceneId === null) memberScenes = without(memberScenes, e.userId);
              else memberScenes = withEntry(memberScenes, e.userId, e.toSceneId);
              break;
            case 'ping':
              // our own were drawn when sent
              if (scene && e.sceneId === scene.id && e.actorId && e.actorId !== userId && now - at < PING_STALE_MS) {
                pings.push({ id: ++pingIds, sceneId: scene.id, at: e.at, actorId: e.actorId, own: false });
              }
              break;
            case 'reload':
              reload = true;
              break;
            case 'system':
              system.push(e);
              break;
          }
          if (reload) break; // the load replaces the rest
        }

        const moves = new Map(
          [...store.moves()].filter(([id, m]) => serverTokens.has(id) && (m.seq === null || m.seq > seq)),
        );
        const selectedId = store.selectedId();
        patchState(store, {
          scene,
          serverTokens,
          moves: moves.size === store.moves().size ? store.moves() : moves,
          seq,
          activeSceneId,
          memberScenes,
          requestedSceneId,
          selectedId: selectedId !== null && serverTokens.has(selectedId) ? selectedId : null,
          pings: pings.length ? [...store.pings(), ...pings].slice(-KEEP_PINGS) : store.pings(),
        });
        if (notice) say(notice);
        // after the core state, so a game's handler sees the tokens as of its event
        for (const e of system) store._feed.next(e);
        if (reload) load();
      };

      const flush = () => {
        scheduled = false;
        cancelFrame = null;
        const batch = queue;
        queue = [];
        apply(batch);
      };

      const receive = (event: VttEvent<TData>) => {
        if (event.type === 'reload' || queue.length >= MAX_QUEUED) {
          load();
          return;
        }
        queue.push({ event, at: Date.now() });
        if (!scheduled) {
          scheduled = true;
          cancelFrame = frame(flush);
        }
      };

      const lost = () => {
        stream?.unsubscribe();
        stream = null;
        patchState(store, { live: false });
        retryLater();
      };

      const connect = () => {
        const tableId = store.tableId();
        if (!tableId) return;
        patchState(store, { live: true });
        stream = transport.events(tableId, store.seq()).subscribe({ next: receive, error: lost, complete: lost });
      };

      // loading again is also how the table reconnects: the state through HTTP (where an expired
      // session gets refreshed), then the stream from its seq
      function load(): void {
        const tableId = store.tableId();
        if (!tableId) return;
        stop();
        patchState(store, { status: store.status() === 'ready' ? 'ready' : 'loading', live: false });
        // never older than what the tab has applied, so a reload for an event isn't answered from before it
        loading = transport.load(tableId, store.requestedSceneId(), store.seq()).subscribe({
          next: (table) => {
            failures = 0;
            applyLoad(table);
            connect();
          },
          error: (error: unknown) => {
            loading = null;
            if (isVttError(error) && error.status === 404) {
              if (store.requestedSceneId() !== null) {
                // the scene asked for is gone: show the current one
                patchState(store, { requestedSceneId: null });
                say("That scene isn't there any more.");
                load();
              } else {
                end("This table isn't available to you.");
              }
            } else if (
              isVttError(error) &&
              error.status >= 400 &&
              error.status < 500 &&
              error.status !== 401 &&
              error.status !== 429
            ) {
              end(error.message || "This table can't be opened.");
            } else {
              retryLater();
            }
          },
        });
      }

      return {
        /** Open a table; sceneId null shows the viewer's current scene and follows it */
        open(tableId: string, sceneId: string | null = null): void {
          stop();
          commands.unsubscribe();
          commands = new Subscription();
          failures = 0;
          patchState(store, { ...initialState<TData>(), tableId, requestedSceneId: sceneId, status: 'loading' });
          load();
        },
        /** Show another scene (GMs); null goes back to following the current one */
        showScene(sceneId: string | null): void {
          patchState(store, { requestedSceneId: sceneId });
          load();
        },
        /** Load the state again: the game knows what the viewer sees of tokens changed */
        reload(): void {
          if (store.status() === 'ready') load();
        },
        moveToken(tokenId: string, cell: Cell): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const token = store.tokens().get(tokenId);
          if (!tableId || !scene || !token?.canMove || sameCell(token.cell, cell)) return;
          const ticket = ++tickets;
          patchState(store, { moves: withEntry(store.moves(), tokenId, { cell, ticket, seq: null }) });
          const command: VttCommand = { type: 'token.move', commandId: newId(), sceneId: scene.id, tokenId, cell };
          const sent = transport
            .send(tableId, command)
            .pipe(
              retry({
                count: 3,
                delay: (error: unknown, n) => (retryable(error) ? timer(250 * 2 ** n) : throwError(() => error)),
              }),
            )
            .subscribe({
              next: ({ seq }) => {
                const move = store.moves().get(tokenId);
                if (move?.ticket !== ticket) return; // a newer move of it is on its way
                patchState(store, {
                  moves:
                    seq === null || seq <= store.seq()
                      ? without(store.moves(), tokenId)
                      : withEntry(store.moves(), tokenId, { ...move, seq }),
                });
              },
              error: (error: unknown) => {
                if (store.moves().get(tokenId)?.ticket === ticket) {
                  patchState(store, { moves: without(store.moves(), tokenId) });
                }
                say(moveError(error));
              },
            });
          commands.add(sent);
        },
        /** Ping a point in cells; drawn here at once */
        ping(at: Cell): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const userId = store.userId();
          const now = Date.now();
          if (!tableId || !scene || !userId || now - lastPingAt < PING_GAP_MS) return;
          lastPingAt = now;
          const own: VttPing = { id: ++pingIds, sceneId: scene.id, at, actorId: userId, own: true };
          patchState(store, { pings: [...store.pings(), own].slice(-KEEP_PINGS) });
          commands.add(
            transport.send(tableId, { type: 'ping', sceneId: scene.id, at }).subscribe({
              error: (error: unknown) => {
                if (isVttError(error) && error.status === 429) say('Too many pings. Wait a moment.');
              },
            }),
          );
        },
        select(tokenId: string | null): void {
          patchState(store, { selectedId: tokenId });
        },
        setTool(tool: VttToolId): void {
          patchState(store, { tool });
        },
        dismissNotice(): void {
          patchState(store, { notice: null });
        },
        close(): void {
          stop();
          commands.unsubscribe();
          commands = new Subscription();
          patchState(store, { live: false });
        },
      };
    }),
    withHooks({
      onDestroy(store) {
        store.close();
        store._feed.complete();
      },
    }),
  );
}

/** The table with no game state of its own; provide it on the page (one table per tab) */
export const VttTableStore = signalStore(withVttTable());
