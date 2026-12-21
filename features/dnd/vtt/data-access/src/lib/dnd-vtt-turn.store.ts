import { DestroyRef, effect, inject, Signal, untracked } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { Cell, VttRole, VttScene, VttSystemFeed, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttRefusedMove } from '@ttrpg-ui/shared/vtt/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { tableRequests } from './dnd-vtt-requests';
import { showWarnings } from './dnd-vtt-spells.store';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;
type Actions = DndVttModels.Spells.VttCharacterActionsSchema;
type MoveRequest = DndVttModels.Spells.VttMoveRequestedPayload;
type ItemUse = DndVttModels.Items.VttItemUseSchema;

interface TurnState {
  /** the action lists of the character asked for last */
  characterActions: Actions | null;
  actionsLoading: boolean;
  /** DMs: players' asks to move past a speed, until answered or the turn moves on */
  moveRequests: readonly MoveRequest[];
  /** the clock's last recharge of a character the viewer edits (or any, for a DM), for the page to tell or ask */
  itemsRecharged: DndVttModels.Items.VttItemsRechargedPayload | null;
}

const toPath = (path: readonly Cell[] | undefined) => path?.map((cell) => [cell.x, cell.y]);

/**
 * A turn's actions and movement (docs/vtt/lld-dnd.md, "Actions and movement on a turn"): a character's action lists
 * and stars, standard actions, standing up, Undo of a move, and a player's ask to move past its speed with the DMs'
 * answer. After withVttTable
 */
export function withDndTurn() {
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
      props: type<{ systemFeed: Observable<VttSystemFeed>; tokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<TurnState>({ characterActions: null, actionsLoading: false, moveRequests: [], itemsRecharged: null }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { command, fail } = tableRequests(store, transport, notifications);
      const warned = (result: { warnings?: string[] }) => showWarnings(notifications, result.warnings);
      const forget = (requestId: string) =>
        patchState(store, { moveRequests: store.moveRequests().filter((r) => r.request_id !== requestId) });
      return {
        /** a character's lists, or a marker's */
        loadActions(target: DndVttModels.Vtt.DndPlayTarget): void {
          const tableId = store.tableId();
          if (!tableId) return;
          const shown = store.characterActions();
          const same =
            'character_id' in target
              ? shown?.character_id === target.character_id
              : shown?.token_id === target.token_id;
          if (!same) patchState(store, { characterActions: null });
          patchState(store, { actionsLoading: true });
          const read =
            'character_id' in target
              ? transport.characterActions(tableId, target.character_id)
              : transport.tokenActions(tableId, target.token_id);
          read.subscribe({
            next: (characterActions) => patchState(store, { characterActions, actionsLoading: false }),
            error: (error: unknown) => {
              patchState(store, { actionsLoading: false });
              fail("Couldn't load the character's actions")(error);
            },
          });
        },
        /** shown at once; put back if the server refuses */
        setFavorite(key: string, favorite: boolean): void {
          const tableId = store.tableId();
          const lists = store.characterActions();
          const characterId = lists?.character_id;
          if (!tableId || !lists || !characterId) return;
          const mark = (on: boolean): Actions => ({
            ...lists,
            actions: lists.actions.map((a) => (a.key === key ? { ...a, favorite: on } : a)),
            spells: lists.spells.map((s) => (s.key === key ? { ...s, favorite: on } : s)),
          });
          patchState(store, { characterActions: mark(favorite) });
          transport.setActionFavorite(tableId, characterId, key, favorite).subscribe({
            error: (error: unknown) => {
              if (store.characterActions()?.character_id === lists.character_id)
                patchState(store, { characterActions: mark(!favorite) });
              fail("Couldn't change the star")(error);
            },
          });
        },
        /**
         * an entry of the lists: Dash adds the speed, Dodge and Disengage their effects; the rest (an attack, a feature)
         * mark what it takes. entryKey: an attack's or a feature's own, for Recently used
         */
        takeAction(
          target: DndVttModels.Vtt.DndPlayTarget,
          code: string,
          uses: DndVttModels.Spells.DndTurnUse,
          entryKey?: string,
        ): void {
          const body = {
            type: 'action.take' as const,
            ...target,
            action: code,
            uses,
            ...(entryKey ? { entry_key: entryKey } : {}),
          };
          command(body, "Couldn't take the action", warned);
        },
        /** one more of a limited use used (a Rage), shown in the lists at once */
        spendUse(characterId: string, key: string): void {
          const lists = store.characterActions();
          const use = lists?.limited_uses.find((u) => u.key === key);
          if (!lists || !use || use.used >= use.max) return;
          const used = use.used + 1;
          patchState(store, {
            characterActions: {
              ...lists,
              limited_uses: lists.limited_uses.map((u) => (u.key === key ? { ...u, used } : u)),
            },
          });
          command({ type: 'use.set', character_id: characterId, use_key: key, used }, `Couldn't spend a ${use.name}`);
        },
        /**
         * an item's entry used: one taken (a potion), or its charges spent; then: what it did (what's left, the last
         * charge's d20, the undo)
         */
        useItem(
          characterId: string,
          entry: DndVttModels.Spells.VttActionEntrySchema,
          spend: { item_charges?: number; last_charge_roll?: number },
          then: (item: ItemUse | undefined) => void,
        ): void {
          const uses = entry.uses === 'other' ? 'action' : entry.uses;
          const body = { type: 'action.take' as const, character_id: characterId, action: entry.code, uses };
          command({ ...body, entry_key: entry.key, ...spend }, `Couldn't use ${entry.name}`, (result) => {
            warned(result);
            then(result.item);
          });
        },
        /** what a use or a recharge did, put back (its snackbar's Undo) */
        undoItem(undoId: string, then?: () => void): void {
          command({ type: 'item.undo', undo_id: undoId }, "Couldn't undo it", () => then?.());
        },
        /** a recharge waiting for the players' roll: theirs (each die), or the app's */
        rechargeItem(
          characterId: string,
          itemId: string,
          rolled: number[] | null,
          then: (item?: ItemUse) => void,
        ): void {
          const body = { type: 'item.recharge' as const, character_id: characterId, character_item_id: itemId };
          command(rolled ? { ...body, rolled } : body, "Couldn't recharge it", (result) => then(result.item));
        },
        standUp(target: DndVttModels.Vtt.DndPlayTarget): void {
          command({ type: 'stand.up', ...target }, "Couldn't stand up", warned);
        },
        /** the caller's last move goes back, with the movement it spent */
        undoMove(): void {
          command({ type: 'move.undo' }, "Couldn't undo the move");
        },
        /** a player's move past its speed, sent to the DMs */
        requestMove(tokenId: string, cell: Cell, path?: readonly Cell[]): void {
          const asked = { type: 'move.request' as const, token_id: tokenId, x: cell.x, y: cell.y, path: toPath(path) };
          command(asked, "Couldn't ask the DM", () =>
            notifications.open({ message: 'Asked the DM to let it move further' }).subscribe(),
          );
        },
        /** DMs: make the move the player asked for */
        allowMove(request: MoveRequest): void {
          forget(request.request_id);
          command(
            {
              type: 'token.move',
              token_id: request.token_id,
              x: request.x,
              y: request.y,
              request_id: request.request_id,
              ...(request.path ? { path: request.path } : {}),
            },
            "Couldn't make the move",
          );
        },
        refuseMove(request: MoveRequest): void {
          forget(request.request_id);
          command(
            {
              type: 'move.refuse',
              request_id: request.request_id,
              user_id: request.user_id,
              token_id: request.token_id,
            },
            "Couldn't refuse the move",
          );
        },
      };
    }),
    withHooks({
      onInit(store) {
        const notifications = inject(SharedNotificationService);
        const tokenName = (id: string) => store.tokens().get(id)?.name || 'the token';
        // a player's move past its speed: the server's reason, and Ask the DM
        effect(() => {
          const refused = store.refusedMove();
          if (!refused || refused.error.code !== DndVttModels.Spells.PAST_SPEED || refused.moves.length !== 1) return;
          const [move] = refused.moves;
          untracked(() =>
            notifications
              .open({ message: refused.error.message, state: 'warning', actions: [{ label: 'Ask the DM' }] })
              .subscribe((action) => {
                if (action === 'Ask the DM') store.requestMove(move.tokenId, move.cell, move.path);
              }),
          );
        });
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') return;
          if (event.name === 'move.requested') {
            const request = event.payload as MoveRequest;
            patchState(store, { moveRequests: [...store.moveRequests(), request] });
            const over = request.feet - request.left;
            notifications
              .open({
                message: `Move ${tokenName(request.token_id)} ${request.feet} ft, ${over} ft past its speed?`,
                actions: [{ label: 'Allow' }, { label: 'Refuse' }],
                duration: 'until-dismissed',
              })
              .subscribe((action) => {
                const still = store.moveRequests().find((r) => r.request_id === request.request_id);
                if (!still) return;
                if (action === 'Allow') store.allowMove(still);
                else if (action === 'Refuse') store.refuseMove(still);
              });
          } else if (event.name === 'move.refused') {
            const refused = event.payload as DndVttModels.Spells.VttMoveRefusedPayload;
            patchState(store, {
              moveRequests: store.moveRequests().filter((r) => r.request_id !== refused.request_id),
            });
            if (refused.user_id === store.userId())
              notifications
                .open({ message: `The DM didn't let ${tokenName(refused.token_id)} move further`, state: 'info' })
                .subscribe();
          } else if (event.name === 'items.changed' || event.name === 'items.recharged') {
            // the open lists read the character's items again
            const { character_id: characterId } = event.payload as DndVttModels.Items.VttItemsChangedPayload;
            if (store.characterActions()?.character_id === characterId)
              store.loadActions({ character_id: characterId });
            if (event.name === 'items.recharged')
              patchState(store, { itemsRecharged: event.payload as DndVttModels.Items.VttItemsRechargedPayload });
          } else if (event.name === 'encounter.turned' || event.name === 'encounter.ended') {
            // a waiting ask lapses as the turn moves on
            patchState(store, { moveRequests: [] });
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
