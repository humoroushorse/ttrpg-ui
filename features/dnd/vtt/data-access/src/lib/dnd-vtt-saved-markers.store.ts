import { inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods, withState } from '@ngrx/signals';
import { Cell, isVttError, VttRole, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { geometryOf, nearestFreeCell, newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
type Saved = DndVttModels.Vtt.VttSavedMarkerSchema;

interface SavedMarkersState {
  /** the campaign's, in the DMs' order, once DM tools has read them */
  savedMarkers: readonly Saved[];
  savedMarkersBusy: boolean;
}

/**
 * DM tools' saved markers (docs/vtt/lld-dnd.md, "Saved markers"): read when the tab opens, kept here as they change
 * (no table events: only DMs see them), and placed with saved_marker.place
 */
export function withDndSavedMarkers() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; role: VttRole | null }>(),
      props: type<{ tokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<SavedMarkersState>({ savedMarkers: [], savedMarkersBusy: false }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const fail = (summary: string) => (error: unknown) => {
        patchState(store, { savedMarkersBusy: false });
        const why = isVttError(error) && error.message ? `: ${error.message}` : '';
        notifications.openSnackBar(`${summary}${why}`, 'close', { duration: 5000 });
      };
      const replace = (marker: Saved) =>
        patchState(store, {
          savedMarkersBusy: false,
          savedMarkers: store.savedMarkers().map((m) => (m.id === marker.id ? marker : m)),
        });
      /** a new one, last in the list */
      const create = (marker: DndVttModels.Vtt.VttSavedMarkerInput) => {
        const tableId = store.tableId();
        if (!tableId || store.savedMarkersBusy()) return;
        patchState(store, { savedMarkersBusy: true });
        transport.createSavedMarker(tableId, marker).subscribe({
          next: (saved) => {
            patchState(store, { savedMarkersBusy: false, savedMarkers: [...store.savedMarkers(), saved] });
            notifications.openSnackBar(`${saved.name} saved`, 'close', { duration: 3000 });
          },
          error: fail("Couldn't save the marker"),
        });
      };
      return {
        loadSavedMarkers(): void {
          const tableId = store.tableId();
          if (!tableId || store.role() !== 'gm') return;
          transport.savedMarkers(tableId).subscribe({
            next: (list) => patchState(store, { savedMarkers: list.entities }),
            error: fail("Couldn't load the saved markers"),
          });
        },
        createSavedMarker: create,
        /** "Save as marker" on a marker on the map: its settings, as the DM sees them */
        saveTokenAsMarker(token: VttToken<Data>, health: DndVttModels.Vtt.VttTokenHealthSchema | null): void {
          const { data } = token;
          create({
            // the label's "#3" is this copy's: each one placed gets its own
            name:
              (data.number === null ? token.name : token.name.replace(new RegExp(` ?#${data.number}$`), '')) ||
              'Marker',
            player_name: data.playerName,
            disposition: data.disposition,
            player_disposition: data.playerDisposition,
            image_url: token.imageUrl,
            size_cells: token.sizeCells,
            layer: token.layer === 'gm' ? 'dm' : 'tokens',
            seen_by: data.seenBy,
            monster_id: data.monsterId,
            hp_max: health?.hp_max ?? null,
            armor_class: health?.armor_class ?? null,
          });
        },
        updateSavedMarker(markerId: string, changes: DndVttModels.Vtt.VttSavedMarkerInput): void {
          if (store.savedMarkersBusy()) return;
          patchState(store, { savedMarkersBusy: true });
          transport.updateSavedMarker(markerId, changes).subscribe({
            next: replace,
            error: fail("Couldn't change the saved marker"),
          });
        },
        deleteSavedMarker(markerId: string): void {
          transport.deleteSavedMarker(markerId).subscribe({
            next: () => patchState(store, { savedMarkers: store.savedMarkers().filter((m) => m.id !== markerId) }),
            error: fail("Couldn't delete the saved marker"),
          });
        },
        /** count copies, the first at `at` (the top-left), or the nearest free spot to the scene's middle */
        placeSavedMarker(markerId: string, count: number, at: Cell | null): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const saved = store.savedMarkers().find((m) => m.id === markerId);
          if (!tableId || !scene || !saved || store.savedMarkersBusy()) return;
          const middle = {
            x: scene.widthCells / 2 - saved.size_cells / 2,
            y: scene.heightCells / 2 - saved.size_cells / 2,
          };
          const spot =
            at ?? nearestFreeCell(scene, geometryOf(scene), store.tokens().values(), middle, saved.size_cells);
          patchState(store, { savedMarkersBusy: true });
          transport
            .command(tableId, {
              type: 'saved_marker.place',
              command_id: newId(),
              scene_id: scene.id,
              saved_marker_id: markerId,
              count,
              x: spot.x,
              y: spot.y,
            })
            .subscribe({
              next: () => patchState(store, { savedMarkersBusy: false }),
              error: fail(`Couldn't place ${saved.name}`),
            });
        },
      };
    }),
  );
}
