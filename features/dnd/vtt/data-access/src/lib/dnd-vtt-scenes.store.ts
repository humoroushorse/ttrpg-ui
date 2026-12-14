import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttRole, VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { toScene } from './dnd-vtt.mapping';
import { withDndPlayerView } from './dnd-vtt-player-view.store';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

interface ScenesState {
  /** DMs: the campaign's scenes, loaded when the scenes panel opens and after the DM changes them */
  scenes: DndVttModels.Vtt.VttSceneSchema[];
  /** DMs: the deleted scenes and how long they're kept; null until Recently deleted is opened */
  recentlyDeleted: DndVttModels.Vtt.VttTrashSchema | null;
}

/** D&D's own events that change the DM's scene list (the core acts on scene.updated and scene.trashed) */
const SCENE_LIST_EVENTS = new Set(['scene.created', 'scene.restored', 'scene.start_saved']);

/**
 * The DM's scenes: the list, Recently deleted, a scene's settings, grid and start layout, and seeing the scene shown
 * as a player would (withDndPlayerView). After withVttTable
 */
export function withDndScenes() {
  return signalStoreFeature(
    {
      state: type<{
        tableId: string | null;
        scene: VttScene | null;
        role: VttRole | null;
        userId: string | null;
        busy: boolean;
        requestedSceneId: string | null;
      }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
      methods: type<{ open(tableId: string, sceneId?: string | null): void }>(),
    },
    withState<ScenesState>({ scenes: [], recentlyDeleted: null }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { done, fail } = tableRequests(store, transport, notifications);

      const loadScenes = () => {
        const tableId = store.tableId();
        if (!tableId || store.role() !== 'gm') return;
        transport.scenes(tableId).subscribe({
          next: (list) => patchState(store, { scenes: list.entities }),
          error: fail("Couldn't load the scenes"),
        });
      };

      const loadRecentlyDeleted = () => {
        const tableId = store.tableId();
        if (!tableId || store.role() !== 'gm') return;
        transport.trash(tableId).subscribe({
          next: (recentlyDeleted) => patchState(store, { recentlyDeleted }),
          error: fail("Couldn't load Recently deleted"),
        });
      };

      /** After a change to the scenes: the list, and Recently deleted once it has been opened */
      const refreshScenes = () => {
        loadScenes();
        if (store.recentlyDeleted() !== null) loadRecentlyDeleted();
      };

      /** A scene's settings: only the fields given change; everyone on it gets scene.updated */
      const updateScene = (sceneId: string, fields: DndVttModels.Vtt.VttSceneFields, then?: () => void): void => {
        patchState(store, { busy: true });
        transport.updateScene(sceneId, fields).subscribe({
          next: (updated) => {
            done();
            if (store.scene()?.id === updated.id) patchState(store, { scene: toScene(updated) });
            patchState(store, { scenes: store.scenes().map((s) => (s.id === updated.id ? updated : s)) });
            then?.();
          },
          error: fail("Couldn't save the scene"),
        });
      };

      return {
        loadScenes,
        loadRecentlyDeleted,
        refreshScenes,
        updateScene,
        /** To Recently deleted with everything under it, for TABLE_TRASH_KEEP_DAYS (30 by default) */
        deleteScene(sceneId: string, then?: () => void): void {
          patchState(store, { busy: true });
          transport.deleteScene(sceneId).subscribe({
            next: () => {
              done();
              refreshScenes();
              then?.();
            },
            error: fail("Couldn't delete the scene"),
          });
        },
        restoreScene(sceneId: string): void {
          patchState(store, { busy: true });
          transport.restoreScene(sceneId).subscribe({
            next: (scene) => {
              done();
              refreshScenes();
              notifications.open({ message: `${scene.name} is back.`, state: 'success' }).subscribe();
            },
            error: fail("Couldn't restore the scene"),
          });
        },
        /** A new scene; `then` gets it, so the page can open it */
        createScene(
          fields: DndVttModels.Vtt.VttSceneFields,
          then?: (scene: DndVttModels.Vtt.VttSceneSchema) => void,
        ): void {
          const tableId = store.tableId();
          if (!tableId) return;
          patchState(store, { busy: true });
          transport.createScene(tableId, fields).subscribe({
            next: (scene) => {
              done();
              loadScenes();
              then?.(scene);
            },
            error: fail("Couldn't make the scene"),
          });
        },
        /** A copy, here or in another campaign the DM runs; `then` gets the new scenes, the copy of this one first */
        copyScene(
          sceneId: string,
          body: DndVttModels.SceneCopy.VttSceneCopy,
          then?: (result: DndVttModels.SceneCopy.VttSceneCopyResult) => void,
        ): void {
          if (store.busy()) return;
          patchState(store, { busy: true });
          transport.copyScene(sceneId, body).subscribe({
            next: (result) => {
              done();
              if (!body.campaign_id || body.campaign_id === store.tableId()) loadScenes();
              then?.(result);
            },
            error: fail("Couldn't copy the scene"),
          });
        },
        /** The shown scene's grid, fitted to its map; the stream's scene.updated redraws it for everyone */
        saveGrid(fields: DndVttModels.Vtt.VttSceneFields, then?: () => void): void {
          const scene = store.scene();
          if (!scene) return;
          patchState(store, { busy: true });
          transport.updateScene(scene.id, fields).subscribe({
            next: (updated) => {
              done();
              // now, not when the stream's scene.updated comes: the grid doesn't jump back meanwhile
              if (store.scene()?.id === updated.id) patchState(store, { scene: toScene(updated) });
              then?.();
            },
            error: fail("Couldn't save the grid"),
          });
        },
        /** Where the shown scene's tokens are now becomes its start layout, for resetSceneToStart */
        saveSceneStart(): void {
          const scene = store.scene();
          if (!scene) return;
          patchState(store, { busy: true });
          transport.saveSceneStart(scene.id).subscribe({
            next: (saved) => {
              patchState(store, {
                busy: false,
                scenes: store.scenes().map((s) => (s.id === saved.id ? saved : s)),
              });
              notifications.openSnackBar('Saved as the start. Reset puts every token back here.', 'close', {
                duration: 4000,
              });
            },
            error: fail("Couldn't save the start"),
          });
        },
        /** The shown scene back to its start; the stream's scene.reset reloads every tab on it, this one too */
        resetSceneToStart(): void {
          const scene = store.scene();
          if (!scene) return;
          patchState(store, { busy: true });
          transport.resetScene(scene.id).subscribe({ next: done, error: fail("Couldn't reset the scene") });
        },
        /** Everyone to this scene; the stream's scene.activated moves them */
        activateScene(sceneId: string): void {
          const tableId = store.tableId();
          if (!tableId) return;
          patchState(store, { busy: true });
          transport.setActiveScene(tableId, sceneId).subscribe({ next: done, error: fail("Couldn't switch scenes") });
        },
      };
    }),
    withHooks({
      onInit(store) {
        // another DM's scene made, restored or saved as a start: the DM's list follows, once it was loaded
        // (this tab's own changes refresh it when they're answered)
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') return;
          const theirs = SCENE_LIST_EVENTS.has(event.name) && event.actorId !== store.userId();
          if (theirs && store.scenes().length > 0) store.refreshScenes();
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
    withDndPlayerView(),
  );
}
