import { computed, DestroyRef, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttCellRun, VttRole, VttScene, VttSystemFeed, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type Area = DndVttModels.Areas.VttAreaSchema;

interface AreasState {
  /** the scene's areas the viewer may see, in the order drawn */
  areas: readonly Area[];
}

/** Areas on the scene shown (docs/vtt/lld-dnd.md, "Areas"): DMs draw them; players see those on and shown */
export function withDndAreas() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; role: VttRole | null; busy: boolean }>(),
      props: type<{
        systemFeed: Observable<VttSystemFeed>;
        tokens: Signal<ReadonlyMap<string, VttToken<DndVttModels.Vtt.DndTokenData>>>;
      }>(),
    },
    withState<AreasState>({ areas: [] }),
    withComputed((store) => ({
      /** where arriving characters go, and players place their own: the scene's arrival zone while it's on */
      arrivalArea: computed(() => store.areas().find((a) => a.kind === 'arrival' && a.active) ?? null),
    })),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { command } = tableRequests(store, transport, notifications);
      return {
        addArea(
          kind: DndVttModels.Areas.DndDrawnAreaKind,
          name: string,
          cells: VttCellRun[],
          fields: DndVttModels.Areas.DndAreaFields = {},
        ): void {
          command({ type: 'area.add', area_kind: kind, ...fields, name, cells: [...cells] }, "Couldn't add the area");
        },
        updateArea(areaId: string, fields: DndVttModels.Areas.DndAreaFields): void {
          command({ type: 'area.update', area_id: areaId, ...fields }, "Couldn't change the area");
        },
        /**
         * An area slid to new cells: shown there at once, so it doesn't jump back until the server's area.updated
         * arrives; put back where it was if the move is refused
         */
        moveArea(areaId: string, cells: VttCellRun[]): void {
          const before = store.areas().find((a) => a.id === areaId);
          if (!before) return;
          const put = (area: Area) =>
            patchState(store, { areas: store.areas().map((a) => (a.id === areaId ? area : a)) });
          put({ ...before, cells: [...cells] });
          command(
            { type: 'area.update', area_id: areaId, cells: [...cells] },
            "Couldn't move the area",
            undefined,
            () => put(before),
          );
        },
        removeArea(areaId: string): void {
          command({ type: 'area.remove', area_id: areaId }, "Couldn't delete the area");
        },
      };
    }),
    withHooks({
      onInit(store) {
        const notifications = inject(SharedNotificationService);
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            patchState(store, { areas: (event.system as DndTableSystem | null)?.areas ?? [] });
            return;
          }
          // DMs are sent every scene's
          if (event.sceneId !== store.scene()?.id) return;
          if (event.name === 'area.added' || event.name === 'area.updated') {
            const { area } = event.payload as DndVttModels.Areas.VttAreaPayload;
            const others = store.areas();
            const at = others.findIndex((a) => a.id === area.id);
            patchState(store, { areas: at < 0 ? [...others, area] : others.map((a, i) => (i === at ? area : a)) });
          } else if (event.name === 'area.entered') {
            const { area_id: areaId, token_id: tokenId } = event.payload as DndVttModels.Areas.VttAreaEnteredPayload;
            const token = store.tokens().get(tokenId)?.name || 'A token';
            const area = store.areas().find((a) => a.id === areaId)?.name ?? 'a trap';
            notifications.openSnackBar(`${token} entered ${area}`, 'close', { duration: 8000 });
          } else if (event.name === 'area.removed') {
            const { area_id: id } = event.payload as DndVttModels.Areas.VttAreaRemovedPayload;
            patchState(store, { areas: store.areas().filter((a) => a.id !== id) });
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
