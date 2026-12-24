import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { isVttError, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { DndVttTransport } from './dnd-vtt.transport';
type Clock = DndVttModels.Dice.VttClockSchema;
type ClockCommand = Extract<DndVttModels.Vtt.VttCommandBody, { type: 'clock.set' | 'clock.next' }>;
interface ClockState {
  /** the campaign's time in its world, the same at every table */
  clock: Clock;
  /** what the last change went past (dawn, dusk, midnight), for what recharges */
  clockPassed: DndVttModels.Dice.VttClockChangedPayload['passed'];
}
/** The campaign's clock (docs/vtt/lld-dnd.md, "Clock"): DMs move it, everyone sees it. After withVttTable */
export function withDndClock() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<ClockState>({ clock: DndVttModels.Dice.DND_CLOCK_DEFAULT, clockPassed: [] }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const send = (body: ClockCommand) => {
        const tableId = store.tableId();
        if (!tableId) return;
        transport.command(tableId, { ...body, command_id: newId() }).subscribe({
          error: (error: unknown) => {
            const why = isVttError(error) && error.message ? `: ${error.message}` : '';
            notifications.open({ message: `Couldn't move the clock${why}`, state: 'error' }).subscribe();
          },
        });
      };
      return {
        /** DMs: a day, a time, or a part of the day (exact false); what's left out stays */
        setClock(change: { day?: number; minute?: number; exact?: boolean }): void {
          send({ type: 'clock.set', ...change });
        },
        /** DMs: on to the start of the next part of the day */
        nextClock(): void {
          send({ type: 'clock.next' });
        },
      };
    }),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            const system = event.system as DndTableSystem | null;
            patchState(store, { clock: system?.clock ?? DndVttModels.Dice.DND_CLOCK_DEFAULT, clockPassed: [] });
            return;
          }
          if (event.name === 'clock.changed') {
            const { clock, passed } = event.payload as DndVttModels.Dice.VttClockChangedPayload;
            patchState(store, { clock, clockPassed: passed });
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
