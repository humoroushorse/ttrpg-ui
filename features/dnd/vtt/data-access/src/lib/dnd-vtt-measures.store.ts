import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import {
  isVttError,
  VttMeasure,
  VttScene,
  VttShare,
  VttSharedMeasure,
  VttSystemFeed,
} from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { SceneCommandBody } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

/** a dragged measure's updates at most this often, so a drag is about 10 a second (the server allows 15) */
const DRAG_EVERY_MS = 100;
/** a dragged measure with no word for this long is gone: its tab closed mid-drag */
const LIVE_STALE_MS = 3000;

interface MeasuresState {
  /** the others' measures on the scene shown, one a person: kept, or being dragged (live) */
  measures: readonly VttSharedMeasure[];
  /** someone else's measure just kept, for the page to announce */
  lastShown: VttSharedMeasure | null;
  /** bumped when a DM cleared the viewer's own: the page drops it too */
  ownCleared: number;
  /** the viewer's own, kept from before (a reload): the page shows it again */
  ownLoaded: VttMeasure | null;
}

/** what a measure has besides its kind and ends, as it came */
const measureParts = (measure: VttMeasure): Partial<VttMeasure> => {
  const { stops, via, size, blocked, warning } = measure;
  return Object.fromEntries(
    Object.entries({ stops, via, size, blocked, warning }).filter(([, value]) => value !== undefined),
  );
};

/** who sees a shown measure, as the API names them; Only me isn't sent */
const audienceOf = (share: Exclude<VttShare, 'self'>) => (share === 'gms' ? 'dms' : 'everyone');

const toShared = (schema: DndVttModels.Measures.VttSharedMeasureSchema, live: boolean): VttSharedMeasure | null =>
  schema.measure ? { ...schema.measure, userId: schema.user_id, name: schema.name, ...(live ? { live } : {}) } : null;

/**
 * Shared measures (docs/vtt/lld-core.md, "Measures"): the measures others show everyone on the scene, and the
 * viewer's own sent out: live while dragged (throttled), kept with `showMeasure`, taken away with `clearMeasure`
 * (a DM's pick of anyone's)
 */
export function withDndMeasures() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; userId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<MeasuresState>({ measures: [], lastShown: null, ownCleared: 0, ownLoaded: null }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      let pending: VttMeasure | null | undefined;
      let timer: ReturnType<typeof setTimeout> | null = null;
      // a drag update waiting when the viewer leaves the table isn't sent
      inject(DestroyRef).onDestroy(() => {
        if (timer) clearTimeout(timer);
      });
      let sentAt = 0;
      let shownTo: Exclude<VttShare, 'self'> = 'everyone';
      const send = (body: SceneCommandBody, failed: string | null) => {
        const tableId = store.tableId();
        const scene = store.scene();
        if (!tableId || !scene) return;
        const sent = { ...body, scene_id: scene.id, command_id: newId() } as DndVttModels.Vtt.VttCommandBody;
        transport.command(tableId, sent).subscribe({
          error: (error: unknown) => {
            if (!failed) return;
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.openSnackBar(`${failed}${why}`, 'close', { duration: 5000 });
          },
        });
      };
      const flush = () => {
        timer = null;
        if (pending === undefined) return;
        const measure = pending;
        pending = undefined;
        sentAt = Date.now();
        // a dropped drag update is only a missed frame: no snackbar
        send({ type: 'measure.drag', measure, audience: audienceOf(shownTo) }, null);
      };
      return {
        /** The viewer's measure as it's dragged, null when the drag ends: live, never kept */
        dragMeasure(measure: VttMeasure | null, share: Exclude<VttShare, 'self'>): void {
          pending = measure;
          shownTo = share;
          if (timer) return;
          const wait = Math.max(sentAt + DRAG_EVERY_MS - Date.now(), 0);
          // the end of a drag goes at once, so it doesn't linger on the others' maps
          if (measure === null || wait === 0) flush();
          // eslint-disable-next-line no-restricted-globals -- the drag's send rate; cleared on destroy
          else timer = setTimeout(flush, wait);
        },
        /** The viewer's measure kept for everyone on the scene, or the DMs, replacing the one they had anywhere */
        showMeasure(measure: VttMeasure, share: Exclude<VttShare, 'self'>): void {
          if (timer) clearTimeout(timer);
          timer = null;
          pending = undefined;
          send({ type: 'measure.show', measure, audience: audienceOf(share) }, "Couldn't show your measure");
        },
        /** The viewer's own measure taken away, or a DM's pick of anyone's */
        clearMeasure(userId?: string): void {
          send(
            userId ? { type: 'measure.clear', user_id: userId } : { type: 'measure.clear' },
            "Couldn't clear the measure",
          );
        },
      };
    }),
    withHooks({
      onInit(store) {
        const upsert = (measure: VttSharedMeasure) => {
          const others = store.measures().filter((m) => m.userId !== measure.userId);
          patchState(store, { measures: [...others, measure] });
        };
        const remove = (userId: string, onlyLive = false) =>
          patchState(store, {
            measures: store.measures().filter((m) => m.userId !== userId || (onlyLive && !m.live)),
          });
        const liveAt = new Map<string, number>();
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            const mine = store.userId();
            const loaded = (system?.measures ?? []).flatMap((m) => toShared(m, false) ?? []);
            const own = loaded.find((m) => m.userId === mine);
            patchState(store, {
              measures: loaded.filter((m) => m.userId !== mine),
              ownLoaded: own ? { kind: own.kind, from: own.from, to: own.to, ...measureParts(own) } : null,
            });
            liveAt.clear();
            return;
          }
          // DMs are sent every scene's
          if (event.sceneId !== store.scene()?.id) return;
          if (event.name === 'measure.cleared') {
            const { user_id: userId } = event.payload as DndVttModels.Measures.VttMeasureClearedPayload;
            if (userId === store.userId()) patchState(store, { ownCleared: store.ownCleared() + 1 });
            else remove(userId);
            return;
          }
          if (event.name !== 'measure.shown' && event.name !== 'measure.dragged') return;
          const schema = event.payload as DndVttModels.Measures.VttSharedMeasureSchema;
          if (schema.user_id === store.userId()) return;
          const live = event.name === 'measure.dragged';
          const measure = toShared(schema, live);
          if (!measure) {
            remove(schema.user_id, true);
            return;
          }
          upsert(measure);
          if (live) liveAt.set(measure.userId, Date.now());
          else patchState(store, { lastShown: measure });
        });
        // a drag whose tab went quiet is taken off the map
        // eslint-disable-next-line no-restricted-globals -- sweeps drags gone quiet; cleared on destroy
        const sweep = setInterval(() => {
          const now = Date.now();
          for (const [userId, at] of liveAt) {
            if (now - at < LIVE_STALE_MS) continue;
            liveAt.delete(userId);
            remove(userId, true);
          }
        }, 1000);
        inject(DestroyRef).onDestroy(() => {
          subscription.unsubscribe();
          clearInterval(sweep);
        });
      },
    }),
  );
}
