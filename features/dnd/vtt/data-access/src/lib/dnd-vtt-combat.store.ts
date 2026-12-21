import { computed, DestroyRef, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { isVttError, VttRole, VttScene, VttSystemFeed, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  applyEncounterEvent,
  diceNotice,
  ENCOUNTER_EVENTS,
  endedNotice,
  followFight,
  withCombat,
} from './dnd-vtt-combat';
import { DndTableSystem } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type CombatBody = DistributiveOmit<
  Extract<
    DndVttModels.Vtt.VttCommandBody,
    {
      type:
        | 'encounter.start'
        | 'encounter.end'
        | 'combatant.add'
        | 'combatant.remove'
        | 'initiative.roll'
        | 'initiative.sort'
        | 'combatant.update'
        | 'turn.next'
        | 'turn.previous';
    }
  >,
  'scene_id' | 'command_id'
>;

type Encounter = DndVttModels.Vtt.VttEncounterSchema;

interface CombatState {
  encounter: Encounter | null;
  /** players: fights on other scenes they play a combatant in, followed from here */
  fightsElsewhere: Encounter[];
  /** markers that dropped to 0, for the DMs' prompt */
  downed: DndVttModels.Vtt.VttCombatantDownPayload[];
  combatBusy: boolean;
}

/** The fight on the scene shown, after withVttTable */
export function withDndCombat() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; role: VttRole | null }>(),
      props: type<{
        systemFeed: Observable<VttSystemFeed>;
        tokens: Signal<ReadonlyMap<string, VttToken<Data>>>;
      }>(),
    },
    withState<CombatState>({ encounter: null, fightsElsewhere: [], downed: [], combatBusy: false }),
    withComputed((store) => ({
      /** what the canvas draws: the tokens with their turn ring and reaction */
      tableTokens: computed(() => withCombat(store.tokens(), store.encounter())),
      combatantsByToken: computed(
        () => new Map((store.encounter()?.combatants ?? []).map((c) => [c.token_id, c] as const)),
      ),
      currentCombatant: computed(() => {
        const encounter = store.encounter();
        return encounter?.combatants.find((c) => c.id === encounter.turn_combatant_id) ?? null;
      }),
      /** another DM may have answered already */
      pendingDown: computed(() => {
        const ids = new Set((store.encounter()?.combatants ?? []).map((c) => c.id));
        return store.downed().filter((d) => ids.has(d.combatant_id));
      }),
    })),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      /** on the scene shown, or a followed fight's scene */
      const send = (body: CombatBody, failed: string, sceneId = store.scene()?.id): void => {
        const tableId = store.tableId();
        if (!tableId || !sceneId) return;
        patchState(store, { combatBusy: true });
        const command = { ...body, command_id: newId(), scene_id: sceneId } as DndVttModels.Vtt.VttCommandBody;
        transport.command(tableId, command).subscribe({
          next: () => patchState(store, { combatBusy: false }),
          error: (error: unknown) => {
            patchState(store, { combatBusy: false });
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.openSnackBar(`${failed}${why}`, 'close', { duration: 5000 });
          },
        });
      };

      return {
        startEncounter(): void {
          send({ type: 'encounter.start' }, "Couldn't start the fight");
        },
        endEncounter(): void {
          send({ type: 'encounter.end' }, "Couldn't end the fight");
        },
        /** without a roll, it waits for one from the tracker or a DM's number */
        joinFight(tokenId: string, roll: boolean, mode: DndVttModels.Vtt.DndRollMode = 'normal'): void {
          send({ type: 'combatant.add', token_id: tokenId, roll, mode }, "Couldn't add it to initiative");
        },
        leaveFight(combatantId: string): void {
          send({ type: 'combatant.remove', combatant_id: combatantId }, "Couldn't remove it from initiative");
        },
        /**
         * fight: the one shown, or one followed from another scene; rolled: the d20s rolled at the table, for one
         * combatant (the campaign's players roll their own)
         */
        rollInitiative(
          combatantIds: string[],
          mode: DndVttModels.Vtt.DndRollMode = 'normal',
          fight = store.encounter(),
          rolled?: number[],
        ): void {
          if (!combatantIds.length) return;
          const body = { type: 'initiative.roll' as const, combatant_ids: combatantIds, mode };
          send(rolled ? { ...body, rolled } : body, "Couldn't roll", fight?.scene_id);
        },
        sortInitiative(): void {
          send({ type: 'initiative.sort' }, "Couldn't sort the order");
        },
        updateCombatant(combatantId: string, change: DndVttModels.Vtt.DndCombatantChange): void {
          send({ type: 'combatant.update', combatant_id: combatantId, ...change }, "Couldn't change it");
        },
        nextTurn(fight = store.encounter()): void {
          send({ type: 'turn.next', from: fight?.turn_seq ?? 0 }, "Couldn't end the turn", fight?.scene_id);
        },
        previousTurn(): void {
          send({ type: 'turn.previous', from: store.encounter()?.turn_seq ?? 0 }, "Couldn't go back a turn");
        },
        dismissDown(combatantId: string): void {
          patchState(store, { downed: store.downed().filter((d) => d.combatant_id !== combatantId) });
        },
      };
    }),
    withHooks({
      onInit(store) {
        const notifications = inject(SharedNotificationService);
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            patchState(store, {
              encounter: system?.encounter ?? null,
              fightsElsewhere: system?.fightsElsewhere ?? [],
              downed: [],
            });
            return;
          }
          // DMs are sent every scene's events; a player, those of the fights they're in elsewhere
          if (event.sceneId !== store.scene()?.id) {
            if (store.role() === 'player' && ENCOUNTER_EVENTS.has(event.name)) {
              patchState(store, { fightsElsewhere: followFight(store.fightsElsewhere(), event.name, event.payload) });
            }
            return;
          }
          if (event.name === 'combatant.down') {
            const down = event.payload as DndVttModels.Vtt.VttCombatantDownPayload;
            const others = store.downed().filter((d) => d.combatant_id !== down.combatant_id);
            patchState(store, { downed: [...others, down] });
            return;
          }
          if (!ENCOUNTER_EVENTS.has(event.name)) return;
          patchState(store, { encounter: applyEncounterEvent(store.encounter(), event.name, event.payload) });
          const dice = diceNotice(event.name, event.payload, store.tokens());
          if (dice) notifications.openSnackBar(dice, 'close', { duration: 5000 });
          if (event.name !== 'encounter.turned') return;
          const turn = event.payload as DndVttModels.Vtt.VttEncounterTurnedPayload;
          const notice = turn.back ? null : endedNotice(turn.ended, store.tokens());
          if (notice) notifications.openSnackBar(notice, 'close', { duration: 5000 });
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
