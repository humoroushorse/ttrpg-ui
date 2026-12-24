import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { isVttError, VttRole, VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';
import { withDndMeasures } from './dnd-vtt-measures.store';
import { withDndClock } from './dnd-vtt-clock.store';
import { withDndLog } from './dnd-vtt-log.store';
interface DiceState {
  /** the campaign's play settings: who rolls the game's dice */
  play: DndVttModels.Dice.DndPlaySettings;
}
/**
 * The dice panel's rolls (docs/vtt/lld-dnd.md, "Dice"), and the campaign's play settings. A roll needs no scene,
 * so it works behind the curtain too, and comes back as a campaign log entry (withDndLog). After withVttTable
 */
export function withDndDice() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<DiceState>({ play: DndVttModels.Dice.DND_PLAY_DEFAULT }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => ({
      /**
       * The server rolls, to whoever the viewer's rolls go to; the log brings it back. characterId: the character the
       * viewer speaks as (its @DEX), null for the server's choice
       */
      rollDice(
        expression: string,
        mode: DndVttModels.Vtt.DndRollMode,
        purpose = '',
        characterId: string | null = null,
        /** told whether it went through, so a box can keep what was typed until it did */
        done?: (ok: boolean) => void,
      ): void {
        const tableId = store.tableId();
        if (!tableId) return;
        const body: DndVttModels.Vtt.VttCommandBody = { type: 'dice.roll', expression, mode, command_id: newId() };
        if (purpose.trim()) body.purpose = purpose.trim();
        if (characterId) body.character_id = characterId;
        transport.command(tableId, body).subscribe({
          next: () => done?.(true),
          error: (error: unknown) => {
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.open({ message: `Couldn't roll${why}`, state: 'error' }).subscribe();
            done?.(false);
          },
        });
      },
      /** a roll the server builds from a character's sheet (an attack, its damage); the log brings it back */
      rollSheet(request: Omit<Extract<DndVttModels.Vtt.VttCommandBody, { type: 'roll.sheet' }>, 'type'>): void {
        const tableId = store.tableId();
        if (!tableId) return;
        transport.command(tableId, { ...request, type: 'roll.sheet', command_id: newId() }).subscribe({
          error: (error: unknown) => {
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.open({ message: `Couldn't roll${why}`, state: 'error' }).subscribe();
          },
        });
      },
    })),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            patchState(store, { play: system?.play ?? DndVttModels.Dice.DND_PLAY_DEFAULT });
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
 * What the table shares beyond the map: measures, dice rolls, the campaign's play settings, its clock and its log.
 * One feature, since signalStore takes at most 15
 */
export function withDndShared() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; userId: string | null; role: VttRole | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withDndMeasures(),
    withDndDice(),
    withDndClock(),
    withDndLog(),
  );
}
