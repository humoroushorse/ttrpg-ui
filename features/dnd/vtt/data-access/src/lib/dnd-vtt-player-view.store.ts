import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';

interface PlayerViewState {
  /** whom the DM is seeing the table as; null in the DM's own view */
  viewingAs: DndVttModels.PlayerView.DndViewAs | null;
  /** the last load's: where that player really is */
  viewing: DndVttModels.PlayerView.VttViewingSchema | null;
}

/**
 * Player view (docs/vtt/lld-dnd.md, "Player view"): a DM sees the scene they have open as one of the players, or a
 * new player, would. The table opens again with the transport reading as that player, and again as the DM to go
 * back. In this tab only, and a reload ends it.
 */
export function withDndPlayerView() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; requestedSceneId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
      methods: type<{ open(tableId: string, sceneId?: string | null): void }>(),
    },
    withState<PlayerViewState>({ viewingAs: null, viewing: null }),
    withMethods((store, transport = inject(DndVttTransport)) => {
      // the scene the DM had asked for (null: following the table), to go back to
      let dmScene: string | null = null;
      return {
        /** On the scene shown; another player while viewing keeps the DM's way back */
        viewAsPlayer(player: DndVttModels.PlayerView.DndViewAs): void {
          const tableId = store.tableId();
          const scene = store.scene();
          if (!tableId || !scene) return;
          if (!store.viewingAs()) dmScene = store.requestedSceneId();
          transport.setViewAs(player, scene.id);
          patchState(store, { viewingAs: player, viewing: null });
          store.open(tableId, scene.id);
        },
        endPlayerView(): void {
          const tableId = store.tableId();
          if (!tableId || !store.viewingAs()) return;
          transport.setViewAs(null);
          patchState(store, { viewingAs: null, viewing: null });
          store.open(tableId, dmScene);
        },
      };
    }),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load')
            patchState(store, { viewing: (event.system as DndTableSystem | null)?.viewing ?? null });
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
