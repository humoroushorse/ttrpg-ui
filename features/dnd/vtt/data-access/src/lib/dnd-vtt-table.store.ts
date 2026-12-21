import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStore, withHooks, withMethods, withState } from '@ngrx/signals';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { withVttTable } from '@ttrpg-ui/shared/vtt/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { withDndAreas } from './dnd-vtt-areas.store';
import { withDndCasts } from './dnd-vtt-casts.store';
import { withDndCombat } from './dnd-vtt-combat.store';
import { withDndCurtain } from './dnd-vtt-curtain.store';
import { withDndShared } from './dnd-vtt-dice.store';
import { withDndLinks } from './dnd-vtt-links.store';
import { withDndSavedMarkers } from './dnd-vtt-saved-markers.store';
import { withDndMonsters } from './dnd-vtt-monsters.store';
import { DndTableSystem } from './dnd-vtt.mapping';
import { withDndPlacement } from './dnd-vtt-placement.store';
import { withDndPlay } from './dnd-vtt-play.store';
import { tableRequests } from './dnd-vtt-requests';
import { withDndScenes } from './dnd-vtt-scenes.store';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;

interface DndTableState {
  /** how characters arrive and who places summons (everyone gets them) */
  tableSettings: DndVttModels.Vtt.VttTableSettingsSchema;
  /** DMs: the campaign's members, for moving players between scenes */
  members: DndCampaignModels.Campaigns.CampaignMember[];
  /** the selected token's character for its card: AC, hit points, conditions, as the viewer may see them */
  card: DndVttModels.Vtt.VttCharacterCardSchema | null;
  /** a request in flight (the features' too) */
  busy: boolean;
  /** the frame stays open when the map is clicked; another token still takes its place */
  frameLocked: boolean;
}

/**
 * The D&D table: the core's table (withVttTable) with D&D's tokens, combat, monsters, scenes, placing
 * tokens, play, the DM's curtain, areas and scene links, the dice panel, plus the table's settings, members and the selected
 * token's card. Provided on the page, one per tab.
 */
export const DndVttTableStore = signalStore(
  withVttTable<Data>(),
  withDndCombat(),
  withDndMonsters(),
  withDndSavedMarkers(),
  withState<DndTableState>({
    tableSettings: DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT,
    members: [],
    card: null,
    busy: false,
    frameLocked: false,
  }),
  withDndScenes(),
  withDndPlacement(),
  withDndPlay(),
  withDndCurtain(),
  withDndAreas(),
  withDndLinks(),
  withDndCasts(),
  withDndShared(),
  withMethods(
    (
      store,
      transport = inject(DndVttTransport),
      campaigns = inject(DndCampaignApiService),
      notifications = inject(SharedNotificationService),
    ) => {
      const { done, fail } = tableRequests(store, transport, notifications);
      return {
        /** A click on the map: a token, or nothing (ignored while the frame is locked) */
        pickToken(tokenId: string | null): void {
          if (tokenId === null && store.frameLocked()) return;
          store.select(tokenId);
        },
        setFrameLocked(frameLocked: boolean): void {
          patchState(store, { frameLocked });
        },
        /** then: once they're in (the curtain's dialog lists the players) */
        loadMembers(then?: () => void): void {
          const tableId = store.tableId();
          if (!tableId || store.role() !== 'gm') return;
          campaigns.getMembers(tableId).subscribe({
            next: (list) => {
              patchState(store, { members: list.entities });
              then?.();
            },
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
      };
    },
  ),
  withHooks({
    onInit(store) {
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
        if (event.name === 'token.away') {
          const { tokens: changes } = event.payload as DndVttModels.Vtt.VttAwayPayload;
          let tokens: Map<string, VttToken<DndVttModels.Vtt.DndTokenData>> | null = null;
          for (const change of changes) {
            const t = store.serverTokens().get(change.token_id);
            if (!t) continue;
            tokens ??= new Map(store.serverTokens());
            tokens.set(t.id, { ...t, data: { ...t.data, away: change.away, awayIn: change.away_in ?? [] } });
          }
          if (tokens) patchState(store, { serverTokens: tokens });
          return;
        }
        if (event.name === 'table.updated') {
          const { settings } = event.payload as DndVttModels.Vtt.VttTableUpdatedPayload;
          const before = store.tableSettings();
          patchState(store, { tableSettings: settings });
          // markers' health looks different to players now (a cue, or a locked bar), or the arrival zone comes
          // into view or goes: the server builds them per viewer, so the scene loads again
          const changed = settings.marker_health !== before.marker_health || settings.arrival !== before.arrival;
          if (store.role() === 'player' && changed) store.reload();
        }
      });
      inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
    },
  }),
);
