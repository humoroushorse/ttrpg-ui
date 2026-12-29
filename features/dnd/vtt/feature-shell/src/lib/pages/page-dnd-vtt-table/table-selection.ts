import { computed, inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttAddEffectService, DndVttJoinChoice } from '@ttrpg-ui/features/dnd/vtt/ui';
import { tableParty } from './table-party';

/**
 * What the tokens selected can have done to them together, by the rules the right-click menu uses for one
 * (table-menu.ts), and Delete and Esc for the selection. Provided on the table page, after its store.
 */
@Injectable()
export class TableSelection {
  private readonly store = inject(DndVttTableStore);
  private readonly confirm = inject(SharedConfirmService);
  private readonly dialogs = inject(MatDialog);
  private readonly addEffectDialog = inject(DndVttAddEffectService);

  private readonly gm = computed(() => this.store.role() === 'gm');
  /** DMs any; players a summon their character controls, when the table lets them */
  readonly removable = computed(() =>
    this.store.selectedTokens().filter((token) => {
      if (this.gm()) return true;
      const mine = this.store.mine().some((c) => c.id === token.data.controllerCharacterId);
      return token.data.kind === 'marker' && mine && this.store.canSummon();
    }),
  );
  /** not in the fight yet, and the viewer's to add */
  readonly joinable = computed(() => {
    if (!this.store.encounter()) return [];
    const fighting = this.store.combatantsByToken();
    return this.store.selectedTokens().filter((t) => !fighting.has(t.id) && (this.gm() || t.canMove));
  });
  /** the server decides each; a player with a character can cast on anything they see */
  readonly canAddStatus = computed(
    () => this.gm() || this.store.mine().length > 0 || this.store.selectedTokens().every((t) => t.canMove),
  );

  remove(): void {
    const tokens = this.removable();
    if (!tokens.length) return;
    const verb = this.gm() ? 'Remove' : 'Dismiss';
    const which = tokens.length === 1 ? tokens[0].name || 'the token' : `${tokens.length} tokens`;
    this.confirm
      .ask({
        title: `${verb} ${which}?`,
        message: tokens.map((t) => t.name || 'Unnamed').join(', '),
        confirm: verb,
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.store.select(null);
        for (const token of tokens) this.store.removeToken(token.id);
      });
  }

  addStatus(): void {
    const fight = { encounter: this.store.encounter(), tokens: this.store.tokens() };
    this.addEffectDialog
      .openForMany(this.store.selectedTokens(), this.gm(), tableParty(this.store), fight)
      .subscribe((result) => {
        if (!result) return;
        for (const target of result.targets) this.store.addEffect(target, result.effect);
      });
  }

  join(choice: DndVttJoinChoice): void {
    for (const token of this.joinable()) this.store.joinFight(token.id, choice.roll, choice.mode);
  }

  /** DMs: shown to everyone, or hidden from the players: one someone plays stays theirs to see */
  hide(hidden: boolean): void {
    for (const token of this.store.selectedTokens()) {
      const played = !!(token.data.characterId || token.data.controllerCharacterId);
      const visibility: DndVttModels.Vtt.DndVisibility = !hidden ? 'everyone' : played ? 'players_of_it' : 'dms';
      if (DndVttModels.Vtt.visibilityOf(token) !== visibility) this.store.setVisibility(token.id, visibility);
    }
  }

  /** Delete or Backspace removes the selection (asking first); Esc clears it. Not while typing or in a dialog */
  onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || this.dialogs.openDialogs.length || elsewhere(event.target)) return;
    if (!this.store.selectedIds().length) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.remove();
    } else if (event.key === 'Escape') {
      this.store.select(null);
    }
  }
}

/** A key meant for something else: a field, or a menu or dialog open over the table */
function elsewhere(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable || !!target.closest('input, textarea, select, .cdk-overlay-container, mat-form-field')
  );
}
