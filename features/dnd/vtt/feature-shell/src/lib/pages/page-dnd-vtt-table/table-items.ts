import { effect, inject, Injectable, untracked } from '@angular/core';
import { of, tap } from 'rxjs';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTableStore, DndVttTransport } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndItemUse, DndVttItemUseService } from '@ttrpg-ui/features/dnd/vtt/ui';
import { DndSheetRollPromptService } from '@ttrpg-ui/features/dnd/sheet/ui';
type Entry = DndVttModels.Spells.VttActionEntrySchema;
type Spell = DndVttModels.Spells.VttSpellEntrySchema;
type ItemUse = DndVttModels.Items.VttItemUseSchema;
type Recharged = DndVttModels.Items.VttItemsRechargedPayload;
/** A spell cast from an item: the table's cast flow does the rest, the item's charges instead of a slot */
export type CastFromItem = (
  spell: Spell,
  level: number,
  item: { item_id: string; item_charges: number; last_charge_roll?: number },
) => void;
/**
 * Items at the table (docs/vtt/lld-dnd.md, "Items at the table"): using one from the action lists (a potion drunk, a
 * wand's charges, a spell cast from it), what's left said with Undo, its last charge's d20 (with Remove it on a 1),
 * and what the clock recharged: said, or asked of its players when they roll their own.
 */
@Injectable()
export class TableItems {
  private readonly store = inject(DndVttTableStore);
  private readonly transport = inject(DndVttTransport);
  private readonly characters = inject(DndCharacterApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly itemUse = inject(DndVttItemUseService);
  private readonly prompts = inject(DndSheetRollPromptService);
  constructor() {
    effect(() => {
      const recharged = this.store.itemsRecharged();
      if (recharged) untracked(() => this.recharged(recharged));
    });
    // a cast from an item spends its charges as it's placed: what's left, and the last charge's d20
    effect(() => {
      const cast = this.store.castItemUse();
      if (cast) untracked(() => this.tell(cast.characterId, cast.item));
    });
  }
  /** an item's entry picked from the lists: false when it's not an item the table spends */
  use(characterId: string, entry: Entry, cast: CastFromItem): boolean {
    const item = entry.item;
    if (entry.kind !== 'item' || !item) return false;
    if (!item.charges_max) {
      this.store.useItem(characterId, entry, {}, (used) => this.tell(characterId, used));
      return true;
    }
    this.itemUse
      .open(entry.name, item)
      .afterClosed()
      .subscribe((pick) => pick && this.picked(characterId, entry, pick, cast));
    return true;
  }
  private picked(characterId: string, entry: Entry, pick: DndItemUse, cast: CastFromItem): void {
    const item = entry.item;
    if (!item) return;
    if (pick.kind === 'recharge') {
      this.askRecharges(characterId, [
        {
          character_item_id: item.character_item_id,
          name: entry.name,
          dice: item.recharge?.dice,
          all: item.recharge?.all,
        },
      ]);
      return;
    }
    const left = (item.charges_max ?? 0) - item.charges_used;
    this.lastChargeRoll(entry.name, !!item.last_charge && pick.charges >= left, (roll) => {
      const spend = { item_charges: pick.charges, ...(roll ? { last_charge_roll: roll } : {}) };
      if (pick.kind === 'spend') {
        this.store.useItem(characterId, entry, spend, (used) => this.tell(characterId, used));
        return;
      }
      this.transport.everySpells(pick.option.name, this.store.characterActions()?.edition ?? 2024).subscribe({
        next: (found) => {
          const spell = found.find((s) => s.spell_id === pick.option.spell_id) ?? found[0];
          if (spell) cast(spell, pick.level, { item_id: item.character_item_id, ...spend });
        },
        error: () =>
          this.notifications.open({ message: `Couldn't load ${pick.option.name}`, state: 'error' }).subscribe(),
      });
    });
  }
  /** with the campaign's players rolling their own, the last charge's d20 first; null: the app rolls it */
  private lastChargeRoll(name: string, last: boolean, then: (roll: number | null) => void): void {
    if (!last || this.store.play().dice !== 'players') {
      then(null);
      return;
    }
    // the d20 goes with the item's use, which says what's wrong with it
    this.prompts.openTotal({
      title: `${name}'s last charge (a d20)`,
      d20: false,
      save: false,
      send: (entered) => {
        then(entered && 'total' in entered ? entered.total : null);
        return of(true);
      },
    });
  }
  /** what a use left, with Undo; a last charge's d20, with Remove it on a 1 */
  tell(characterId: string, used: ItemUse | undefined): void {
    if (!used) return;
    const what =
      used.charges_left !== undefined
        ? `${used.name}: ${used.charges_left} of ${used.charges_max} charges left`
        : used.quantity > 0
          ? `Used ${used.name}: ${used.quantity} left`
          : `Used your last ${used.name}`;
    const undo = used.undo_id;
    this.notifications
      .open({ message: what, ...(undo ? { actions: [{ label: 'Undo' }] } : {}) })
      .subscribe((action) => action === 'Undo' && undo && this.store.undoItem(undo));
    if (used.last_charge_roll === undefined) return;
    const roll = used.last_charge_roll;
    if (roll !== 1) {
      this.notifications.open({ message: `Its last charge: rolled ${roll}. It holds.`, state: 'info' }).subscribe();
      return;
    }
    this.notifications
      .open({
        title: 'Its last charge: rolled a 1',
        message: used.last_charge ?? '',
        state: 'warning',
        actions: [{ label: 'Remove it' }],
        duration: 'until-dismissed',
      })
      .subscribe((action) => {
        if (action !== 'Remove it') return;
        this.characters.deleteItem(characterId, used.character_item_id).subscribe({
          error: () => this.notifications.open({ message: `Couldn't remove ${used.name}`, state: 'error' }).subscribe(),
        });
      });
  }
  /** the clock's recharges: said (a DM's Undo), or asked of its players */
  private recharged(recharged: Recharged): void {
    const pending = recharged.items.filter((i) => i.pending);
    const done = recharged.items.filter((i) => !i.pending);
    const gm = this.store.role() === 'gm';
    if (done.length) {
      const lines = done.map((i) =>
        i.all
          ? `${i.name} regains all`
          : `${i.name} regains ${i.regained} (${i.dice}${i.rolls?.length ? `: ${i.rolls.join(', ')}` : ''})`,
      );
      this.notifications
        .open({ message: lines.join('. '), ...(gm ? { actions: [{ label: 'Undo' }] } : {}) })
        .subscribe((action) => action === 'Undo' && this.store.undoItem(recharged.undo_id));
    }
    if (!pending.length) return;
    // the server sends a character's recharges to its editors and the DMs: a player here plays it
    if (gm) {
      const names = pending.map((i) => i.name).join(', ');
      this.notifications
        .open({ message: `Recharges waiting for their players' rolls: ${names}`, state: 'info' })
        .subscribe();
      return;
    }
    this.askRecharges(recharged.character_id, pending);
  }
  /** each waiting recharge's total, one prompt after another (Cancel stops the rest), each with Roll for me */
  private askRecharges(
    characterId: string,
    items: { character_item_id: string; name: string; dice?: string; all?: boolean }[],
  ): void {
    const [item, ...rest] = items;
    if (!item) return;
    if (!item.dice || item.all) {
      this.store.rechargeItem(characterId, item.character_item_id, (done) => this.tellRecharge(done));
      this.askRecharges(characterId, rest);
      return;
    }
    const commandId = newId();
    this.prompts
      .openTotal({
        title: `${item.name}'s recharge (${item.dice})`,
        d20: false,
        save: false,
        send: (entered) =>
          this.store
            .sendEntered(
              {
                type: 'item.recharge',
                character_id: characterId,
                character_item_id: item.character_item_id,
                ...(entered ? { entered } : {}),
              },
              commandId,
            )
            .pipe(tap((result) => this.tellRecharge(result.item))),
      })
      .afterClosed()
      .subscribe((sent) => sent && this.askRecharges(characterId, rest));
  }
  private tellRecharge(item: ItemUse | undefined): void {
    if (!item) return;
    this.notifications
      .open({ message: `${item.name} regains ${item.regained}: ${item.charges_left} of ${item.charges_max} charges` })
      .subscribe();
  }
}
