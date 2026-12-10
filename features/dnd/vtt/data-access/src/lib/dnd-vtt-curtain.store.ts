import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttRole, VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type Card = DndVttModels.Vtt.VttCharacterCardSchema;

interface CurtainState {
  /** DMs: the curtain as it is */
  curtain: DndVttModels.Vtt.VttCurtainSchema;
  /** a player behind the curtain: no scene, only their own characters */
  curtained: boolean;
  /** behind the curtain: the player's characters, as cards, in the server's order */
  curtainCards: Card[];
}

const UP: DndVttModels.Vtt.VttCurtainSchema = { down: false, lifted_user_ids: [] };

/**
 * The DM's curtain (docs/vtt/lld-dnd.md, "DM curtain"). DMs set it; a player whose side of it changes gets
 * `reload` from the server and loads again, so the load says which side they're on. After withVttTable
 */
export function withDndCurtain() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; role: VttRole | null; busy: boolean }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<CurtainState>({ curtain: UP, curtained: false, curtainCards: [] }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { fail } = tableRequests(store, transport, notifications);
      return {
        /** DMs: down for every player but `liftedUserIds`, or up when `down` is false */
        setCurtain(down: boolean, liftedUserIds: readonly string[] = []): void {
          const tableId = store.tableId();
          if (!tableId) return;
          const curtain = { down, lifted_user_ids: down ? [...liftedUserIds] : [] };
          patchState(store, { busy: true });
          transport.setCurtain(tableId, curtain).subscribe({
            // now, not when curtain.changed comes back, so the banner doesn't lag the dialog
            next: () => patchState(store, { curtain, busy: false }),
            error: fail(down ? "Couldn't put the curtain down" : "Couldn't lift the curtain"),
          });
        },
        /** Behind the curtain: the player's characters' cards (hit points, statuses), one request each */
        loadCurtainCards(characterIds: readonly string[]): void {
          const tableId = store.tableId();
          patchState(store, { curtainCards: [] });
          if (!tableId) return;
          const order = (cards: Card[]) =>
            characterIds.flatMap((id) => cards.find((card) => card.character_id === id) ?? []);
          for (const id of characterIds) {
            transport.character(tableId, id).subscribe({
              next: (card) => patchState(store, { curtainCards: order([...store.curtainCards(), card]) }),
              error: fail("Couldn't load your character"),
            });
          }
        },
      };
    }),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            const curtained = system?.curtained ?? false;
            patchState(store, { curtain: system?.curtain ?? UP, curtained });
            if (curtained) store.loadCurtainCards(system?.characterIds ?? []);
            else if (store.curtainCards().length) patchState(store, { curtainCards: [] });
            return;
          }
          if (event.name === 'curtain.changed') {
            patchState(store, { curtain: event.payload as DndVttModels.Vtt.VttCurtainSchema });
            return;
          }
          if (event.name === 'character.updated' && store.curtained()) {
            const { character_id: id, health } = event.payload as DndVttModels.Vtt.VttCharacterUpdatedPayload;
            patchState(store, {
              curtainCards: store.curtainCards().map((card) => (card.character_id === id ? { ...card, health } : card)),
            });
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
