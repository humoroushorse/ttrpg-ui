import { computed, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { tapResponse } from '@ngrx/operators';
import { debounceTime, map, Observable, of, pipe, switchMap, tap } from 'rxjs';
import { isVttError, VttRole, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { geometryOf, nearestFreeCell, newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
type Monster = DndVttModels.Monster.DndMonster;

interface MonstersState {
  /** the last search, so turning "SRD only" on or off runs it again */
  monsterQuery: DndVttModels.Monster.DndMonsterQuery;
  /** temporary, while developing: off lists and places every monster (if the server allows it) */
  srdOnly: boolean;
  monsters: DndVttModels.Monster.DndMonsterSummary[];
  /** how many match, when that's more than the page */
  monstersTotal: number;
  monstersLoading: boolean;
  /** the campaign's base edition, once read: the list shows its monsters */
  monsterEdition: DndVttModels.Monster.DndEdition | null;
  monstersBusy: boolean;
  /** the stat block panel's monster */
  statBlockId: string | null;
  /** stat blocks read so far: the catalog changes only on a data load */
  statBlocks: Readonly<Record<string, Monster>>;
}

const SEARCH_DEBOUNCE_MS = 250;
// kept through logout, like the table's view settings
const SRD_ONLY_KEY = 'dnd.vtt.srd-only';

/** DM tools' Monsters tab and the stat block panel, after withVttTable */
export function withDndMonsters() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; role: VttRole | null }>(),
      props: type<{ tokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<MonstersState>(() => ({
      monsterQuery: { name: '', challengeRating: null, creatureType: null },
      srdOnly: inject(SharedLocalStorageService).getPersistent<boolean>(SRD_ONLY_KEY) !== false,
      monsters: [],
      monstersTotal: 0,
      // until the first search answers, so the list doesn't say "No monsters match"
      monstersLoading: true,
      monsterEdition: null,
      monstersBusy: false,
      statBlockId: null,
      statBlocks: {},
    })),
    withComputed((store) => ({
      statBlock: computed(() => {
        const id = store.statBlockId();
        return id ? (store.statBlocks()[id] ?? null) : null;
      }),
    })),
    withMethods(
      (
        store,
        transport = inject(DndVttTransport),
        campaigns = inject(DndCampaignApiService),
        notifications = inject(SharedNotificationService),
        storage = inject(SharedLocalStorageService),
      ) => {
        const tell = (summary: string, error: unknown) => {
          const why = isVttError(error) && error.message ? `: ${error.message}` : '';
          notifications.openSnackBar(`${summary}${why}`, 'close', { duration: 5000 });
        };
        const edition = (tableId: string): Observable<DndVttModels.Monster.DndEdition> => {
          const known = store.monsterEdition();
          if (known) return of(known);
          return campaigns.getById(tableId).pipe(
            map((campaign) => campaign.rules.edition),
            tap((monsterEdition) => patchState(store, { monsterEdition })),
          );
        };
        /** debounced, and a newer search drops the one in flight */
        const searchMonsters = rxMethod<DndVttModels.Monster.DndMonsterQuery>(
          pipe(
            tap((monsterQuery) => patchState(store, { monsterQuery })),
            debounceTime(SEARCH_DEBOUNCE_MS),
            tap(() => patchState(store, { monstersLoading: true })),
            switchMap((query) => {
              const tableId = store.tableId();
              if (!tableId || store.role() !== 'gm') {
                patchState(store, { monstersLoading: false });
                return of(null);
              }
              return edition(tableId).pipe(
                switchMap((year) => transport.monsters(query, year, store.srdOnly())),
                tapResponse({
                  next: (list) =>
                    patchState(store, { monsters: list.entities, monstersTotal: list.total_entities_count }),
                  error: (error: unknown) => tell("Couldn't load the monsters", error),
                  finalize: () => patchState(store, { monstersLoading: false }),
                }),
              );
            }),
          ),
        );
        const openStatBlock = (monsterId: string): void => {
          patchState(store, { statBlockId: monsterId });
          if (store.statBlocks()[monsterId]) return;
          transport.monster(monsterId).subscribe({
            next: (monster) => patchState(store, { statBlocks: { ...store.statBlocks(), [monster.id]: monster } }),
            error: (error: unknown) => {
              if (store.statBlockId() === monsterId) patchState(store, { statBlockId: null });
              tell("Couldn't load the stat block", error);
            },
          });
        };
        return {
          searchMonsters,
          openStatBlock,
          setSrdOnly(srdOnly: boolean): void {
            storage.setPersistent(SRD_ONLY_KEY, srdOnly);
            patchState(store, { srdOnly });
            searchMonsters(store.monsterQuery());
          },
          placeMonsters(place: DndVttModels.Monster.DndMonsterPlace): void {
            const tableId = store.tableId();
            const scene = store.scene();
            if (!tableId || !scene || store.monstersBusy()) return;
            const middle = {
              x: scene.widthCells / 2 - place.sizeCells / 2,
              y: scene.heightCells / 2 - place.sizeCells / 2,
            };
            const at =
              place.at ?? nearestFreeCell(scene, geometryOf(scene), store.tokens().values(), middle, place.sizeCells);
            patchState(store, { monstersBusy: true });
            transport
              .command(tableId, {
                type: 'monster.place',
                command_id: newId(),
                scene_id: scene.id,
                monster_id: place.monsterId,
                count: place.count,
                hit_points: place.hitPoints,
                layer: place.hidden ? 'dm' : 'tokens',
                srd_only: store.srdOnly(),
                x: at.x,
                y: at.y,
              })
              .subscribe({
                next: () => patchState(store, { monstersBusy: false }),
                error: (error: unknown) => {
                  patchState(store, { monstersBusy: false });
                  tell(place.count === 1 ? "Couldn't place the monster" : "Couldn't place the monsters", error);
                },
              });
          },
          /** A monster token's stat block (DMs; Option-click, right-click); anything else is ignored */
          openStatBlockOf(tokenId: string): void {
            const monsterId = store.tokens().get(tokenId)?.data.monsterId;
            if (monsterId && store.role() === 'gm') openStatBlock(monsterId);
          },
          closeStatBlock(): void {
            patchState(store, { statBlockId: null });
          },
        };
      },
    ),
  );
}
