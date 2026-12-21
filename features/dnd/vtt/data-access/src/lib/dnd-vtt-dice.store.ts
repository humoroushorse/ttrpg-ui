import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { isVttError, VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';
import { withDndMeasures } from './dnd-vtt-measures.store';
import { withDndClock } from './dnd-vtt-clock.store';
type Roll = DndVttModels.Dice.VttDiceRollSchema;
/** as many as the server keeps */
const KEPT = 50;
interface DiceState {
  /** the dice panel's rolls the viewer may see, newest first */
  diceRolls: readonly Roll[];
  /** a roll just come in, for the page to announce */
  lastDiceRoll: Roll | null;
  /** the campaign's play settings: who rolls the game's dice */
  play: DndVttModels.Dice.DndPlaySettings;
}
/**
 * The dice panel's rolls (docs/vtt/lld-dnd.md, "Dice"), and the campaign's play settings. A roll needs no scene,
 * so it works behind the curtain too. After withVttTable
 */
export function withDndDice() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<DiceState>({ diceRolls: [], lastDiceRoll: null, play: DndVttModels.Dice.DND_PLAY_DEFAULT }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => ({
      /** The server rolls; dice.rolled brings it back */
      rollDice(expression: string, mode: DndVttModels.Vtt.DndRollMode, audience: DndVttModels.Dice.DndShare): void {
        const tableId = store.tableId();
        if (!tableId) return;
        transport.command(tableId, { type: 'dice.roll', expression, mode, audience, command_id: newId() }).subscribe({
          error: (error: unknown) => {
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.open({ message: `Couldn't roll${why}`, state: 'error' });
          },
        });
      },
    })),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            patchState(store, {
              diceRolls: system?.diceRolls ?? [],
              play: system?.play ?? DndVttModels.Dice.DND_PLAY_DEFAULT,
            });
            return;
          }
          if (event.name === 'dice.rolled') {
            const roll = event.payload as Roll;
            const others = store.diceRolls().filter((r) => r.id !== roll.id);
            patchState(store, { diceRolls: [roll, ...others].slice(0, KEPT), lastDiceRoll: roll });
            return;
          }
          if (event.name === 'play.updated') {
            patchState(store, { play: (event.payload as DndVttModels.Dice.VttPlayUpdatedPayload).play });
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}

/**
 * What the table shares beyond the map: measures, dice rolls, the campaign's play settings and its clock. One
 * feature, since signalStore takes at most 15
 */
export function withDndShared() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; userId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withDndMeasures(),
    withDndDice(),
    withDndClock(),
  );
}
