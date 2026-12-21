import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { combatantFace, DndRollAsked, DndVttRollPromptService } from '@ttrpg-ui/features/dnd/vtt/ui';
type Share = DndVttModels.Dice.DndShare;
type Mode = DndVttModels.Vtt.DndRollMode;
export const DICE_PANEL = 'dice';
/** the panel's choices, kept in this browser */
const SHARE_KEY = 'vtt.dice.share';
const CLEAR_KEY = 'vtt.dice.clear-after';
/**
 * The dice panel's place on the page (open from the toolbar, who sees a roll, Clear after rolling), the rolls
 * announced, and the game's rolls when the campaign's players roll their own: a prompt before initiative goes in.
 */
@Injectable()
export class TableDice {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly prompts = inject(DndVttRollPromptService);
  readonly open = computed(() => this.settings.openPanels().includes(DICE_PANEL));
  readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: DICE_PANEL, label: 'Dice', icon: 'casino', shown: this.open() },
  ]);
  readonly share = signal<Share>(
    DndVttModels.Dice.DND_SHARES.find((s) => s === this.storage.getPersistent<Share>(SHARE_KEY)) ?? 'everyone',
  );
  readonly clearAfter = signal(this.storage.getPersistent<boolean>(CLEAR_KEY) === true);
  constructor() {
    effect(() => {
      const roll = this.store.lastDiceRoll();
      if (!roll) return;
      untracked(() => {
        const who = roll.user_id === this.store.userId() ? 'You' : roll.name;
        void this.announcer.announce(`${who} rolled ${roll.expression}: ${roll.total}`, 'polite');
      });
    });
  }
  setShare(share: Share): void {
    this.share.set(share);
    this.storage.setPersistent(SHARE_KEY, share);
  }
  setClearAfter(clearAfter: boolean): void {
    this.clearAfter.set(clearAfter);
    this.storage.setPersistent(CLEAR_KEY, clearAfter);
  }
  roll(expression: string, mode: Mode): void {
    this.store.rollDice(expression, mode, this.share());
  }
  /** With the campaign's players rolling their own, what they rolled first; a row left to the app goes as one */
  rollInitiative(combatantIds: string[], mode: Mode, fight = this.store.encounter()): void {
    if (!combatantIds.length || !fight) return;
    if (this.store.play().dice !== 'players') {
      this.store.rollInitiative(combatantIds, mode, fight);
      return;
    }
    const count = mode === 'normal' ? 1 : 2;
    const asked: DndRollAsked[] = combatantIds.flatMap((id) => {
      const combatant = fight.combatants.find((c) => c.id === id);
      if (!combatant) return [];
      const { name } = combatantFace(combatant, this.store.tokens());
      const dice = mode === 'normal' ? '1d20' : `1d20 with ${mode}`;
      return [{ id, label: `${name || 'A combatant'}'s initiative`, dice, count }];
    });
    this.prompts
      .open(asked.length > 1 ? 'Roll initiative' : (asked[0]?.label ?? 'Roll initiative'), asked)
      .afterClosed()
      .subscribe((answer) => {
        if (!answer) return;
        const byApp = answer.filter((a) => !a.rolled).map((a) => a.id);
        this.store.rollInitiative(byApp, mode, fight);
        for (const a of answer) if (a.rolled) this.store.rollInitiative([a.id], mode, fight, a.rolled);
      });
  }
}
