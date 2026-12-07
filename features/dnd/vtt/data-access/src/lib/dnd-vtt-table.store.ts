import { computed, DestroyRef, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Cell, isVttError, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { withVttTable } from '@ttrpg-ui/shared/vtt/data-access';
import { geometryOf, nearestFreeCell, newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { withDndCombat } from './dnd-vtt-combat.store';
import { withDndMonsters } from './dnd-vtt-monsters.store';
import { DndTableSystem, sceneData, toScene } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
/** A play command before it names its scene and gets its command id */
type PlayBody = DistributiveOmit<
  Extract<
    DndVttModels.Vtt.VttCommandBody,
    { type: 'health.update' | 'health.undo' | 'effect.add' | 'effect.remove' | 'concentration.drop' }
  >,
  'scene_id' | 'command_id'
>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

interface DndTableState {
  /** DMs: the campaign's scenes, loaded when the scenes panel opens and after the DM changes them */
  scenes: DndVttModels.Vtt.VttSceneSchema[];
  /** the campaign's characters: DMs place them; players place their own, when the table lets them */
  characters: DndCampaignModels.Campaigns.CampaignCharacter[];
  /** how characters arrive and who places summons (everyone gets them) */
  tableSettings: DndVttModels.Vtt.VttTableSettingsSchema;
  /** DMs: the campaign's members, for moving players between scenes */
  members: DndCampaignModels.Campaigns.CampaignMember[];
  /** DMs: the deleted scenes and how long they're kept; null until Recently deleted is opened */
  recentlyDeleted: DndVttModels.Vtt.VttTrashSchema | null;
  /** the selected token's character for its card: AC, hit points, conditions, as the viewer may see them */
  card: DndVttModels.Vtt.VttCharacterCardSchema | null;
  /** a DM request in flight */
  busy: boolean;
  /** the frame stays open when the map is clicked; another token still takes its place */
  frameLocked: boolean;
}

/** D&D's own events that change the DM's scene list (the core acts on scene.updated and scene.trashed) */
const SCENE_LIST_EVENTS = new Set(['scene.created', 'scene.restored', 'scene.start_saved']);

/**
 * The D&D table: the core's table (withVttTable) with D&D's tokens, plus what DMs do (scenes, placing and
 * removing tokens). Provided on the page, one per tab.
 */
export const DndVttTableStore = signalStore(
  withVttTable<Data>(),
  withDndCombat(),
  withDndMonsters(),
  withState<DndTableState>({
    scenes: [],
    characters: [],
    tableSettings: DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT,
    members: [],
    recentlyDeleted: null,
    card: null,
    busy: false,
    frameLocked: false,
  }),
  withComputed((store) => {
    /** characters with a token on the scene shown */
    const placed = computed(() => {
      const ids = new Set<string>();
      for (const t of store.tokens().values()) if (t.data.characterId) ids.add(t.data.characterId);
      return ids;
    });
    /** the viewer's own characters (they own them; editors place them through the DM) */
    const mine = computed(() => store.characters().filter((c) => c.owner_id === store.userId()));
    return {
      placed,
      mine,
      /** a player's own characters they may place on the scene shown */
      placeable: computed(() =>
        store.role() === 'player' && store.tableSettings().arrival === 'players'
          ? mine().filter((c) => !placed().has(c.id))
          : [],
      ),
      /** whether the viewer may place summons: DMs, and players when the table lets them */
      canSummon: computed(() => store.role() === 'gm' || store.tableSettings().summons === 'players'),
      arrivalZone: computed(() => sceneData(store.scene()).arrivalZone),
    };
  }),
  withMethods(
    (
      store,
      transport = inject(DndVttTransport),
      campaigns = inject(DndCampaignApiService),
      notifications = inject(SharedNotificationService),
    ) => {
      const fail = (summary: string) => (error: unknown) => {
        patchState(store, { busy: false });
        const why = isVttError(error) && error.message ? `: ${error.message}` : '';
        notifications.openSnackBar(`${summary}${why}`, 'close', { duration: 5000 });
      };
      const done = () => patchState(store, { busy: false });

      /** Where a new token goes: the nearest free spot to `near`, else to the middle of the scene */
      const freeSpot = (sizeCells: number, near: Cell | null = null) => {
        const scene = store.scene();
        if (!scene) return null;
        const middle = near ?? { x: scene.widthCells / 2 - sizeCells / 2, y: scene.heightCells / 2 - sizeCells / 2 };
        return nearestFreeCell(scene, geometryOf(scene), store.tokens().values(), middle, sizeCells);
      };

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

      /** A character's token at a spot (a drop, "Place here"): DMs any; players their own, when allowed */
      const placeCharacterAt = (characterId: string, at: Cell): void => {
        const tableId = store.tableId();
        const scene = store.scene();
        if (!tableId || !scene) return;
        patchState(store, { busy: true });
        transport
          .command(tableId, {
            type: 'token.add',
            command_id: newId(),
            scene_id: scene.id,
            kind: 'character',
            character_id: characterId,
            x: at.x,
            y: at.y,
          })
          .subscribe({ next: done, error: fail("Couldn't place the token") });
      };

      /** A play command on the scene shown (hit points, effects) */
      const play = (body: PlayBody, failed: string, then?: () => void): void => {
        const tableId = store.tableId();
        const scene = store.scene();
        if (!tableId || !scene) return;
        patchState(store, { busy: true });
        const command = { ...body, command_id: newId(), scene_id: scene.id } as DndVttModels.Vtt.VttCommandBody;
        transport.command(tableId, command).subscribe({
          next: () => {
            done();
            then?.();
          },
          error: fail(failed),
        });
      };

      /**
       * DMs: who sees a token besides them. The server sends the players who no longer see it token.removed, and
       * those who now do token.added; a token is never hidden from whoever plays it
       */
      const setVisibility = (tokenId: string, visibility: DndVttModels.Vtt.DndVisibility): void => {
        const tableId = store.tableId();
        const scene = store.scene();
        if (!tableId || !scene) return;
        patchState(store, { busy: true });
        const layer = visibility === 'dms' ? 'dm' : 'tokens';
        const seenBy = visibility === 'players_of_it' ? 'players_of_it' : 'everyone';
        transport
          .command(tableId, {
            type: 'token.update',
            command_id: newId(),
            scene_id: scene.id,
            token_id: tokenId,
            layer,
            seen_by: seenBy,
          })
          .subscribe({ next: done, error: fail("Couldn't change who sees the token") });
      };

      return {
        setVisibility,
        loadScenes,
        loadRecentlyDeleted,
        refreshScenes,
        updateScene,
        placeCharacterAt,
        /** A click on the map: a token, or nothing (ignored while the frame is locked) */
        pickToken(tokenId: string | null): void {
          if (tokenId === null && store.frameLocked()) return;
          store.select(tokenId);
        },
        setFrameLocked(frameLocked: boolean): void {
          patchState(store, { frameLocked });
        },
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
              notifications.openSnackBar(`${scene.name} is back.`, 'close', { duration: 4000 });
            },
            error: fail("Couldn't restore the scene"),
          });
        },
        /** DMs for placing them; players to know their own */
        loadCharacters(): void {
          const tableId = store.tableId();
          if (!tableId) return;
          campaigns.getCharacters(tableId).subscribe({
            next: (list) => patchState(store, { characters: list.entities }),
            error: fail("Couldn't load the campaign's characters"),
          });
        },
        loadMembers(): void {
          const tableId = store.tableId();
          if (!tableId || store.role() !== 'gm') return;
          campaigns.getMembers(tableId).subscribe({
            next: (list) => patchState(store, { members: list.entities }),
            error: fail("Couldn't load the campaign's members"),
          });
        },
        /**
         * One player to a scene, or back with everyone (null); the stream's member.moved updates
         * memberScenes and moves their tabs
         */
        moveMember(userId: string, sceneId: string | null): void {
          const tableId = store.tableId();
          if (!tableId) return;
          patchState(store, { busy: true });
          transport
            .setMemberScene(tableId, userId, sceneId)
            .subscribe({ next: done, error: fail("Couldn't move the player") });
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
        addCharacterToken(characterId: string): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const at = freeSpot(1);
          if (!tableId || !scene || !at) return;
          patchState(store, { busy: true });
          transport
            .command(tableId, {
              type: 'token.add',
              command_id: newId(),
              scene_id: scene.id,
              kind: 'character',
              character_id: characterId,
              x: at.x,
              y: at.y,
            })
            .subscribe({ next: done, error: fail("Couldn't place the token") });
        },
        addMarker(marker: DndVttModels.Vtt.DndMarkerFields): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const at = marker.at ?? freeSpot(marker.sizeCells);
          if (!tableId || !scene || !at || !marker.name.trim()) return;
          patchState(store, { busy: true });
          transport
            .command(tableId, {
              type: 'token.add',
              command_id: newId(),
              scene_id: scene.id,
              kind: 'marker',
              name: marker.name.trim(),
              controller_character_id: marker.controllerCharacterId,
              disposition: marker.disposition,
              size_cells: marker.sizeCells,
              layer: marker.hidden ? 'dm' : 'tokens',
              x: at.x,
              y: at.y,
            })
            .subscribe({ next: done, error: fail("Couldn't place the marker") });
        },
        /** A player's own character, at the nearest free spot in the arrival zone (or the scene's middle) */
        placeOwnCharacter(characterId: string): void {
          const zone = sceneData(store.scene()).arrivalZone;
          const middle = zone ? { x: zone.x + zone.width / 2 - 0.5, y: zone.y + zone.height / 2 - 0.5 } : null;
          const at = freeSpot(1, middle);
          if (at) placeCharacterAt(characterId, at);
        },
        /** Every character without a token here, in the arrival zone (DMs) */
        placeParty(): void {
          const tableId = store.tableId();
          const scene = store.scene();
          if (!tableId || !scene) return;
          patchState(store, { busy: true });
          transport.command(tableId, { type: 'party.place', command_id: newId(), scene_id: scene.id }).subscribe({
            next: ({ seq }) => {
              done();
              if (seq === null) notifications.openSnackBar('Everyone is already here.', 'close', { duration: 3000 });
            },
            error: fail("Couldn't place the party"),
          });
        },
        /** The shown scene's arrival zone, in whole cells; null clears it */
        setArrivalZone(zone: DndVttModels.Vtt.VttCellRectSchema | null): void {
          const scene = store.scene();
          if (scene) updateScene(scene.id, { settings: { arrival_zone: zone } });
        },
        updateTableSettings(patch: Partial<DndVttModels.Vtt.VttTableSettingsSchema>): void {
          const tableId = store.tableId();
          if (!tableId) return;
          patchState(store, { busy: true });
          transport.updateTableSettings(tableId, patch).subscribe({
            // now, not when table.updated comes back: the settings don't flick back meanwhile
            next: (tableSettings) => patchState(store, { tableSettings, busy: false }),
            error: fail("Couldn't change the table's settings"),
          });
        },
        /**
         * A summon or familiar: a marker the character controls, next to that character's token (or where
         * dropped). Players when the table lets them; the server caps how many
         */
        summon(fields: DndVttModels.Vtt.DndSummonFields, at: Cell | null = null): void {
          const tableId = store.tableId();
          const scene = store.scene();
          const name = fields.name.trim();
          if (!tableId || !scene || !name) return;
          const owner = [...store.tokens().values()].find((t) => t.data.characterId === fields.controllerCharacterId);
          const spot = at ?? freeSpot(fields.sizeCells, owner?.cell ?? null);
          if (!spot) return;
          patchState(store, { busy: true });
          transport
            .command(tableId, {
              type: 'token.add',
              command_id: newId(),
              scene_id: scene.id,
              kind: 'marker',
              name,
              controller_character_id: fields.controllerCharacterId,
              size_cells: fields.sizeCells,
              x: spot.x,
              y: spot.y,
            })
            .subscribe({ next: done, error: fail("Couldn't place the summon") });
        },
        /** The card's character: AC, hit points, conditions, as the viewer may see them; null clears it */
        loadCard(characterId: string | null): void {
          const tableId = store.tableId();
          if (!characterId || !tableId) {
            patchState(store, { card: null });
            return;
          }
          if (store.card()?.character_id !== characterId) patchState(store, { card: null });
          transport.character(tableId, characterId).subscribe({
            next: (card) => patchState(store, { card }),
            error: fail("Couldn't load the character"),
          });
        },
        /**
         * Hit points, death saves, exhaustion; a marker's maximum and AC. A character's change shows on
         * every scene (character.updated), a marker's on its own (token.updated)
         */
        updateHealth(target: DndVttModels.Vtt.DndPlayTarget, change: DndVttModels.Vtt.DndHealthChange): void {
          play({ type: 'health.update', ...target, ...change }, "Couldn't change the hit points");
        },
        /** The last change to it in the last 15 minutes, taken back (again: put back) */
        undoHealth(target: DndVttModels.Vtt.DndPlayTarget): void {
          play({ type: 'health.undo', ...target }, "Couldn't undo");
        },
        /**
         * A DM making a monster invisible (a token nobody plays) also takes it from the players, who couldn't see
         * it; "Who sees it" shows it again. The party's own invisible tokens stay, as ghosts
         */
        addEffect(target: DndVttModels.Vtt.DndPlayTarget, effect: DndVttModels.Vtt.DndEffectFields): void {
          const token = 'token_id' in target ? store.tokens().get(target.token_id) : undefined;
          const hides =
            store.role() === 'gm' &&
            effect.condition === 'invisible' &&
            !!token &&
            DndVttModels.Vtt.visibilityOf(token) === 'everyone' &&
            !token.data.characterId &&
            !token.data.controllerCharacterId;
          play({ type: 'effect.add', ...target, ...effect }, "Couldn't add the effect", () => {
            if (!hides || !token) return;
            setVisibility(token.id, 'dms');
            const who = token.name || 'It';
            notifications.openSnackBar(
              `${who} is invisible, so only the DMs see it now. Who sees it, in its right-click menu, shows it again.`,
              'close',
              { duration: 8000 },
            );
          });
        },
        removeEffect(target: DndVttModels.Vtt.DndPlayTarget, effectId: string): void {
          play({ type: 'effect.remove', ...target, effect_id: effectId }, "Couldn't remove the effect");
        },
        /** The caster stops concentrating; what it held up ends everywhere */
        dropConcentration(characterId: string): void {
          play({ type: 'concentration.drop', character_id: characterId }, "Couldn't end the concentration");
        },
        removeToken(tokenId: string): void {
          const tableId = store.tableId();
          const scene = store.scene();
          if (!tableId || !scene) return;
          patchState(store, { busy: true });
          transport
            .command(tableId, { type: 'token.remove', command_id: newId(), scene_id: scene.id, token_id: tokenId })
            .subscribe({ next: done, error: fail("Couldn't remove the token") });
        },
      };
    },
  ),
  withHooks({
    onInit(store) {
      // another DM's scene made, restored or saved as a start: the DM's list follows, once it was loaded
      // (this tab's own changes refresh it when they're answered)
      const subscription = store.systemFeed.subscribe((event) => {
        if (event.type === 'load') {
          const settings = (event.system as DndTableSystem | null)?.settings;
          patchState(store, { tableSettings: settings ?? DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT });
          return;
        }
        if (event.name === 'character.updated') {
          const { character_id: id, health } = event.payload as DndVttModels.Vtt.VttCharacterUpdatedPayload;
          // the character's tokens on this scene; the canvas redraws only those
          let tokens: Map<string, VttToken<DndVttModels.Vtt.DndTokenData>> | null = null;
          for (const t of store.serverTokens().values()) {
            if (t.data.characterId !== id) continue;
            tokens ??= new Map(store.serverTokens());
            tokens.set(t.id, { ...t, data: { ...t.data, health } });
          }
          if (tokens) patchState(store, { serverTokens: tokens });
          const card = store.card();
          if (card?.character_id === id) patchState(store, { card: { ...card, health } });
          return;
        }
        if (event.name === 'table.updated') {
          const { settings } = event.payload as DndVttModels.Vtt.VttTableUpdatedPayload;
          const seen = store.tableSettings().marker_health;
          patchState(store, { tableSettings: settings });
          // markers' health looks different to players now (a cue, or a locked bar): the server builds
          // it per viewer, so the tokens load again
          if (store.role() === 'player' && settings.marker_health !== seen) store.reload();
          return;
        }
        const theirs = SCENE_LIST_EVENTS.has(event.name) && event.actorId !== store.userId();
        if (theirs && store.scenes().length > 0) store.refreshScenes();
      });
      inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
    },
  }),
);
