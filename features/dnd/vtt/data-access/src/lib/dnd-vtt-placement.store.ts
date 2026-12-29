import { computed, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withMethods, withState } from '@ngrx/signals';
import { Cell, VttCellRun, VttRole, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { geometryOf, nearestFreeCell } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;

interface PlacementState {
  /** the campaign's characters: DMs place them; players place their own, when the table lets them */
  characters: DndCampaignModels.Campaigns.CampaignCharacter[];
  /** what the characters the viewer may name as a source give others: the add-status dialog's Feature */
  gives: DndCampaignModels.Campaigns.CampaignGive[];
}

/** Putting tokens on the scene and taking them off: characters, the party, markers, summons. After withVttTable */
export function withDndPlacement() {
  return signalStoreFeature(
    {
      state: type<{
        tableId: string | null;
        scene: VttScene | null;
        role: VttRole | null;
        userId: string | null;
        busy: boolean;
        tableSettings: DndVttModels.Vtt.VttTableSettingsSchema;
      }>(),
      props: type<{ tokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<PlacementState>({ characters: [], gives: [] }),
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
        /** by character; only those with a token on this scene */
        concentrations: computed(() => {
          const out = new Map<string, string>();
          for (const t of store.tokens().values()) {
            const on = t.data.health?.concentrating_on;
            if (t.data.characterId && on) out.set(t.data.characterId, on);
          }
          return out as ReadonlyMap<string, string>;
        }),
        /** a player's own characters they may place on the scene shown */
        placeable: computed(() =>
          store.role() === 'player' && store.tableSettings().arrival === 'players'
            ? mine().filter((c) => !placed().has(c.id))
            : [],
        ),
        /** whether the viewer may place summons: DMs, and players when the table lets them */
        canSummon: computed(() => store.role() === 'gm' || store.tableSettings().summons === 'players'),
      };
    }),
    withMethods(
      (
        store,
        transport = inject(DndVttTransport),
        campaigns = inject(DndCampaignApiService),
        notifications = inject(SharedNotificationService),
      ) => {
        const { fail, command } = tableRequests(store, transport, notifications);

        /** Where a new token goes: the nearest free spot to `near`, else to the middle of the scene */
        const freeSpot = (sizeCells: number, near: Cell | null = null) => {
          const scene = store.scene();
          if (!scene) return null;
          const middle = near ?? { x: scene.widthCells / 2 - sizeCells / 2, y: scene.heightCells / 2 - sizeCells / 2 };
          return nearestFreeCell(scene, geometryOf(scene), store.tokens().values(), middle, sizeCells);
        };

        /** A character's token at a spot (a drop, "Place here"): DMs any; players their own, when allowed */
        const placeCharacterAt = (characterId: string, at: Cell): void =>
          command(
            { type: 'token.add', kind: 'character', character_id: characterId, x: at.x, y: at.y },
            "Couldn't place the token",
          );

        return {
          placeCharacterAt,
          /** DMs for placing them; players to know their own */
          loadCharacters(): void {
            const tableId = store.tableId();
            if (!tableId) return;
            campaigns.getCharacters(tableId).subscribe({
              next: (list) => patchState(store, { characters: list.entities }),
              error: fail("Couldn't load the campaign's characters"),
            });
          },
          /** read again each time the add-status dialog opens: a level up changes the die */
          loadGives(): void {
            const tableId = store.tableId();
            if (!tableId) return;
            campaigns.getGives(tableId).subscribe({
              next: (gives) => patchState(store, { gives }),
              error: fail("Couldn't load what the characters give"),
            });
          },
          addCharacterToken(characterId: string): void {
            const at = freeSpot(1);
            if (at) placeCharacterAt(characterId, at);
          },
          addMarker(marker: DndVttModels.Vtt.DndMarkerFields): void {
            const at = marker.at ?? freeSpot(marker.sizeCells);
            if (!at || !marker.name.trim()) return;
            command(
              {
                type: 'token.add',
                kind: 'marker',
                name: marker.name.trim(),
                controller_character_id: marker.controllerCharacterId,
                disposition: marker.disposition,
                size_cells: marker.sizeCells,
                layer: marker.hidden ? 'dm' : 'tokens',
                x: at.x,
                y: at.y,
              },
              "Couldn't place the marker",
            );
          },
          /** A player's own character, at the nearest free spot to the arrival zone's middle (or the scene's) */
          placeOwnCharacter(characterId: string, zone: readonly VttCellRun[] | null): void {
            const rows = zone?.map(([y]) => y) ?? [];
            const middle = zone?.length
              ? {
                  x: (Math.min(...zone.map(([, from]) => from)) + Math.max(...zone.map(([, , to]) => to))) / 2,
                  y: (Math.min(...rows) + Math.max(...rows)) / 2,
                }
              : null;
            const at = freeSpot(1, middle);
            if (at) placeCharacterAt(characterId, at);
          },
          /** Every character without a token here, in the arrival zone (DMs) */
          placeParty(): void {
            command({ type: 'party.place' }, "Couldn't place the party", ({ seq }) => {
              if (seq === null) notifications.openSnackBar('Everyone is already here.', 'close', { duration: 3000 });
            });
          },
          /**
           * A summon or familiar: a marker the character controls, next to that character's token (or where
           * dropped). Players when the table lets them; the server caps how many
           */
          summon(fields: DndVttModels.Vtt.DndSummonFields, at: Cell | null = null): void {
            const name = fields.name.trim();
            if (!name) return;
            const owner = [...store.tokens().values()].find((t) => t.data.characterId === fields.controllerCharacterId);
            const spot = at ?? freeSpot(fields.sizeCells, owner?.cell ?? null);
            if (!spot) return;
            command(
              {
                type: 'token.add',
                kind: 'marker',
                name,
                controller_character_id: fields.controllerCharacterId,
                size_cells: fields.sizeCells,
                x: spot.x,
                y: spot.y,
              },
              "Couldn't place the summon",
            );
          },
          removeToken(tokenId: string): void {
            command({ type: 'token.remove', token_id: tokenId }, "Couldn't remove the token");
          },
        };
      },
    ),
  );
}
