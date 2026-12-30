import { inject, Signal } from '@angular/core';
import { signalStoreFeature, type, withMethods } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttRole, VttScene, VttSystemFeed, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttRefusedMove } from '@ttrpg-ui/shared/vtt/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';
import { withDndSpells } from './dnd-vtt-spells.store';
import { withDndTurn } from './dnd-vtt-turn.store';

type Data = DndVttModels.Vtt.DndTokenData;

/**
 * Play on the scene shown: hit points, effects, concentration, and who sees a token; casting and active spells
 * (withDndSpells), a turn's actions and movement (withDndTurn), here since a signalStore takes 15 features. After
 * withVttTable
 */
export function withDndPlay() {
  return signalStoreFeature(
    {
      state: type<{
        tableId: string | null;
        scene: VttScene | null;
        role: VttRole | null;
        userId: string | null;
        busy: boolean;
        refusedMove: VttRefusedMove | null;
      }>(),
      props: type<{ tokens: Signal<ReadonlyMap<string, VttToken<Data>>>; systemFeed: Observable<VttSystemFeed> }>(),
    },
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { command } = tableRequests(store, transport, notifications);

      /**
       * DMs: who sees a token besides them. The server sends the players who no longer see it token.removed, and
       * those who now do token.added; a token is never hidden from whoever plays it
       */
      const setVisibility = (tokenId: string, visibility: DndVttModels.Vtt.DndVisibility): void => {
        const layer = visibility === 'dms' ? 'dm' : 'tokens';
        const seenBy = visibility === 'players_of_it' ? 'players_of_it' : 'everyone';
        command(
          { type: 'token.update', token_id: tokenId, layer, seen_by: seenBy },
          "Couldn't change who sees the token",
        );
      };

      /** a DM making a monster invisible (a token nobody plays) also takes it from the players, who couldn't see it */
      const hiddenBy = (target: DndVttModels.Vtt.DndPlayTarget, effect: DndVttModels.Vtt.DndEffectFields) => {
        const token = 'token_id' in target ? store.tokens().get(target.token_id) : undefined;
        const hides =
          store.role() === 'gm' &&
          effect.condition === 'invisible' &&
          !!token &&
          DndVttModels.Vtt.visibilityOf(token) === 'everyone' &&
          !token.data.characterId &&
          !token.data.controllerCharacterId;
        return hides ? token : null;
      };
      const hide = (token: VttToken<Data>): void => {
        setVisibility(token.id, 'dms');
        const who = token.name || 'It';
        notifications.openSnackBar(
          `${who} is invisible, so only the DMs see it now. Who sees it, in its right-click menu, shows it again.`,
          'close',
          { duration: 8000 },
        );
      };
      return {
        setVisibility,
        /**
         * Hit points, death saves, exhaustion; a marker's maximum and AC. A character's change shows on
         * every scene (character.updated), a marker's on its own (token.updated)
         */
        updateHealth(target: DndVttModels.Vtt.DndPlayTarget, change: DndVttModels.Vtt.DndHealthChange): void {
          command({ type: 'health.update', ...target, ...change }, "Couldn't change the hit points");
        },
        /** The last change to it in the last 15 minutes, taken back (again: put back) */
        undoHealth(target: DndVttModels.Vtt.DndPlayTarget): void {
          command({ type: 'health.undo', ...target }, "Couldn't undo");
        },
        /** The party's own invisible tokens stay, as ghosts */
        addEffect(target: DndVttModels.Vtt.DndPlayTarget, effect: DndVttModels.Vtt.DndEffectFields): void {
          const token = hiddenBy(target, effect);
          command({ type: 'effect.add', ...target, ...effect }, "Couldn't add the effect", () => token && hide(token));
        },
        /** one command, so a refusal for one (a Bless that affects 3, for 4) adds it to none */
        addEffects(targets: readonly DndVttModels.Vtt.DndPlayTarget[], effect: DndVttModels.Vtt.DndEffectFields): void {
          const hidden = targets.flatMap((target) => hiddenBy(target, effect) ?? []);
          command({ type: 'effect.add', targets: [...targets], ...effect }, "Couldn't add the effect", () =>
            hidden.forEach(hide),
          );
        },
        removeEffect(target: DndVttModels.Vtt.DndPlayTarget, effectId: string): void {
          command({ type: 'effect.remove', ...target, effect_id: effectId }, "Couldn't remove the effect");
        },
        /** The caster stops concentrating; what it held up ends everywhere */
        dropConcentration(characterId: string): void {
          command({ type: 'concentration.drop', character_id: characterId }, "Couldn't end the concentration");
        },
      };
    }),
    withDndSpells(),
    withDndTurn(),
  );
}
