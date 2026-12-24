import { computed, inject, Injectable, signal } from '@angular/core';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndRollChoices } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { combatantFace, DndRollAsked, DndVttRollPromptService } from '@ttrpg-ui/features/dnd/vtt/ui';
import { TableLog } from './table-log';
type Mode = DndVttModels.Vtt.DndRollMode;
type SheetRoll = Omit<Extract<DndVttModels.Vtt.VttCommandBody, { type: 'roll.sheet' }>, 'type' | 'mode'>;
type Grip = 'one_handed' | 'two_handed';
export const DICE_PANEL = 'dice';
/** Clear after rolling, kept in this browser; who sees a roll is the viewer's own on the server (the log's) */
const CLEAR_KEY = 'vtt.dice.clear-after';
/**
 * The dice panel's place on the page (open from the toolbar, Clear after rolling), and the game's rolls when the
 * campaign's players roll their own: a prompt before initiative goes in. Rolls come back as log entries, which the
 * log announces (TableLog).
 */
@Injectable()
export class TableDice {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly prompts = inject(DndVttRollPromptService);
  private readonly tableLog = inject(TableLog);
  private readonly choices = inject(DndRollChoices);
  readonly open = computed(() => this.settings.openPanels().includes(DICE_PANEL));
  readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: DICE_PANEL, label: 'Dice', icon: 'casino', shown: this.open() },
  ]);
  readonly clearAfter = signal(this.storage.getPersistent<boolean>(CLEAR_KEY) === true);
  /** the next sheet roll's d20 and the grip and damage type last picked per attack: the sheet's choices too */
  readonly nextRoll = this.choices.nextRoll;
  readonly grips = this.choices.grips;
  readonly damageTypes = this.choices.damageTypes;
  /**
   * a roll from a character's sheet, in the scene's fight, with the viewer's Use and Skip for it (the Rolls panel),
   * which reset once it's sent; a d20 one takes Next roll's mode
   */
  rollSheet(request: SheetRoll): void {
    const characterId = request.character_id ?? this.parentCharacter(request.parent_entry_id);
    const d20 = request.kind !== 'damage';
    this.store.rollSheet({ ...request, ...this.choices.request(characterId, d20) });
    this.choices.rolled(characterId, d20);
  }
  /** an attack card's Roll damage; its grip and damage type are kept for that attack's next one */
  rollDamage(roll: { entryId: string; grip: Grip; damageType?: string; key: string }): void {
    this.choices.remember(roll.key, roll.grip, roll.damageType);
    this.rollSheet({
      kind: 'damage',
      parent_entry_id: roll.entryId,
      grip: roll.grip,
      ...(roll.damageType ? { damage_type: roll.damageType } : {}),
    });
  }
  /** an attack card's damage is its character's */
  private parentCharacter(entryId: string | undefined): string | undefined {
    if (!entryId) return undefined;
    return this.store.logEntries().find((e) => e.id === entryId)?.payload.sheet?.character_id;
  }
  setClearAfter(clearAfter: boolean): void {
    this.clearAfter.set(clearAfter);
    this.storage.setPersistent(CLEAR_KEY, clearAfter);
  }
  /** as the character the viewer speaks as in the log, for its @DEX */
  roll(expression: string, mode: Mode, purpose = '', done?: (ok: boolean) => void): void {
    this.store.rollDice(expression, mode, purpose, this.tableLog.speakingAs(), done);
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
