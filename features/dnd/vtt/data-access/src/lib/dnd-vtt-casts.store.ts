import { computed, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { tapResponse } from '@ngrx/operators';
import { debounceTime, map, Observable, of, pipe, switchMap, tap } from 'rxjs';
import { isVttError, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { withCastMarks } from './dnd-vtt-cast-marks';
import { withSharedSpaces } from './dnd-vtt-shared-spaces';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
type Spell = DndVttModels.Casts.DndCastSpellDetail;
type Edition = DndVttModels.Monster.DndEdition;

interface CastsState {
  castQuery: DndVttModels.Casts.DndCastQuery;
  castSpells: DndVttModels.Casts.DndCastSpell[];
  /** how many match, when that's more than the page */
  castSpellsTotal: number;
  castSpellsLoading: boolean;
  /** the campaign's base edition, once read: the list shows its spells */
  castEdition: Edition | null;
  /** spells read so far, with their VTT blocks: the catalog changes only on a data load */
  castDetails: Readonly<Record<string, Spell>>;
  /** a summon with no spell: the creatures its search found */
  summonCreatures: DndVttModels.Summons.DndSummonCreature[];
}

const SEARCH_DEBOUNCE_MS = 250;

/** The Spells tab (docs/vtt/lld-dnd.md, "Spells tab and cast areas") and the marks cast areas put on tokens */
export function withDndCasts() {
  return signalStoreFeature(
    {
      state: type<{
        tableId: string | null;
        scene: VttScene | null;
        busy: boolean;
        areas: readonly DndVttModels.Areas.VttAreaSchema[];
      }>(),
      props: type<{ tableTokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<CastsState>({
      castQuery: { list: 'areas', name: '', shapes: [], level: null },
      castSpells: [],
      castSpellsTotal: 0,
      // until the first search answers, so the list doesn't say "No spells match"
      castSpellsLoading: true,
      castEdition: null,
      castDetails: {},
      summonCreatures: [],
    }),
    withComputed((store) => ({
      /** what the canvas draws: the tokens with their turn ring, reaction, cast marks and shared spaces */
      castTokens: computed(() => withSharedSpaces(withCastMarks(store.tableTokens(), store.areas()))),
    })),
    withMethods(
      (
        store,
        transport = inject(DndVttTransport),
        campaigns = inject(DndCampaignApiService),
        notifications = inject(SharedNotificationService),
      ) => {
        const { command } = tableRequests(store, transport, notifications);
        const tell = (summary: string, error: unknown) => {
          const why = isVttError(error) && error.message ? `: ${error.message}` : '';
          notifications.open({ message: `${summary}${why}`, state: 'error' }).subscribe();
        };
        const edition = (tableId: string): Observable<Edition> => {
          const known = store.castEdition();
          if (known) return of(known);
          return campaigns.getById(tableId).pipe(
            map((campaign) => campaign.rules.edition),
            tap((castEdition) => patchState(store, { castEdition })),
          );
        };
        return {
          /** debounced, and a newer search drops the one in flight */
          searchCastSpells: rxMethod<DndVttModels.Casts.DndCastQuery>(
            pipe(
              tap((castQuery) => patchState(store, { castQuery })),
              debounceTime(SEARCH_DEBOUNCE_MS),
              tap(() => patchState(store, { castSpellsLoading: true })),
              switchMap((query) => {
                const tableId = store.tableId();
                if (!tableId) {
                  patchState(store, { castSpellsLoading: false });
                  return of(null);
                }
                return edition(tableId).pipe(
                  switchMap((year) => transport.castSpells(query, year)),
                  tapResponse({
                    next: (list) =>
                      patchState(store, { castSpells: list.entities, castSpellsTotal: list.total_entities_count }),
                    error: (error: unknown) => tell("Couldn't load the spells", error),
                    finalize: () => patchState(store, { castSpellsLoading: false }),
                  }),
                );
              }),
            ),
          ),
          /** debounced: a summon with no spell searches the edition's creatures by name */
          searchSummonCreatures: rxMethod<string>(
            pipe(
              debounceTime(SEARCH_DEBOUNCE_MS),
              switchMap((name) => {
                const tableId = store.tableId();
                if (!tableId) return of(null);
                return edition(tableId).pipe(
                  switchMap((year) => transport.summonCreatures(name, year)),
                  tapResponse({
                    next: (summonCreatures) => patchState(store, { summonCreatures }),
                    error: (error: unknown) => tell("Couldn't load the creatures", error),
                  }),
                );
              }),
            ),
          ),
          /** What a spell can summon; `then` gets it */
          loadSpellSummons(spellId: string, then: (summons: DndVttModels.Summons.VttSpellSummons) => void): void {
            const tableId = store.tableId();
            if (!tableId) return;
            transport.spellSummons(tableId, spellId).subscribe({
              next: then,
              error: (error: unknown) => tell("Couldn't load what it summons", error),
            });
          },
          /** A summon breaks free of its controller: hostile, controlled by nobody */
          breakFree(tokenId: string): void {
            command(
              { type: 'token.update', token_id: tokenId, controller_character_id: null, disposition: 'hostile' },
              "Couldn't change the summon",
            );
          },
          /** One creature down as a summon; `then` once it's placed */
          placeSummon(fields: DndVttModels.Summons.DndSummonPlace, then?: () => void): void {
            command({ type: 'summon.place', ...fields }, "Couldn't place the summon", then ? () => then() : undefined);
          },
          /** A spell with its VTT block, read once; `then` gets it */
          loadCastSpell(spellId: string, then: (spell: Spell) => void): void {
            const known = store.castDetails()[spellId];
            if (known) {
              then(known);
              return;
            }
            transport.castSpell(spellId).subscribe({
              next: (spell) => {
                patchState(store, { castDetails: { ...store.castDetails(), [spell.id]: spell } });
                then(spell);
              },
              error: (error: unknown) => tell("Couldn't load the spell", error),
            });
          },
        };
      },
    ),
  );
}
