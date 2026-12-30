import { computed, inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndRollChoices } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndSheetRollPromptService, sheetRollTitle } from '@ttrpg-ui/features/dnd/play/ui';
import { combatantFace } from '@ttrpg-ui/features/dnd/vtt/ui';
import type { LogAddDie, LogDamagePick, LogDamageRoll } from '@ttrpg-ui/features/dnd/campaigns/ui';
import { DndCampaignLogApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { TableLog } from './table-log';
type Mode = DndVttModels.Vtt.DndRollMode;
type Fight = DndVttModels.Vtt.VttEncounterSchema;
type SheetRoll = Omit<Extract<DndVttModels.Vtt.VttCommandBody, { type: 'roll.sheet' }>, 'type' | 'mode'>;
export const DICE_PANEL = 'dice';
/** Clear after rolling, kept in this browser; who sees a roll is the viewer's own on the server (the log's) */
const CLEAR_KEY = 'vtt.dice.clear-after';
/**
 * The dice panel's place on the page (open from the toolbar, Clear after rolling), and the game's rolls when the
 * campaign's players roll their own: a prompt before initiative goes in, and one for a sheet roll's total. Rolls come back as log entries, which the
 * log announces (TableLog).
 */
@Injectable()
export class TableDice {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly prompts = inject(DndSheetRollPromptService);
  private readonly tableLog = inject(TableLog);
  private readonly choices = inject(DndRollChoices);
  private readonly logApi = inject(DndCampaignLogApiService);
  private readonly notifications = inject(SharedNotificationService);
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
  rollSheet(request: SheetRoll, attackName?: string): void {
    const characterId = request.character_id ?? this.parentCharacter(request.parent_entry_id);
    const d20 = request.kind !== 'damage';
    const body = { ...request, ...this.choices.request(characterId, d20) };
    if (this.store.play().dice === 'players') {
      this.askTotal(body, characterId, attackName);
      return;
    }
    this.store.rollSheet(body);
    this.choices.rolled(characterId, d20);
  }
  /** the campaign's players roll their own: the total told (or Roll for me), one command id however often it's sent */
  private askTotal(body: SheetRoll, characterId: string | undefined, attackName?: string): void {
    const commandId = newId();
    const d20 = body.kind !== 'damage';
    this.prompts.openTotal({
      title: sheetRollTitle(body, attackName),
      d20,
      save: body.kind === 'save',
      send: (entered) =>
        this.store
          .sendEntered({ ...body, type: 'roll.sheet', ...(entered ? { entered } : {}) }, commandId)
          .pipe(tap(() => this.choices.rolled(characterId, d20))),
    });
  }
  rememberDamage(pick: LogDamagePick): void {
    this.choices.remember(pick.key, pick.grip, pick.damageType);
  }
  /** an attack card's Roll damage; its grip and damage type are kept for that attack's next one */
  /** the log's stream brings the card back with the die */
  addDie(add: LogAddDie): void {
    this.logApi.addToRoll(add.characterId, add.entryId, add.key).subscribe({
      error: (error: unknown) =>
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe(),
    });
  }
  rollDamage(roll: LogDamageRoll): void {
    this.choices.remember(roll.key, roll.grip, roll.damageType);
    this.rollSheet(
      {
        kind: 'damage',
        parent_entry_id: roll.entryId,
        grip: roll.grip,
        ...(roll.damageType ? { damage_type: roll.damageType } : {}),
      },
      roll.attackName,
    );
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
  /**
   * With the campaign's players rolling their own, each combatant's total first, one prompt after another (Cancel
   * stops the rest; Roll for me leaves that one to the app)
   */
  rollInitiative(combatantIds: string[], mode: Mode, fight = this.store.encounter()): void {
    if (!combatantIds.length || !fight) return;
    if (this.store.play().dice !== 'players') {
      this.store.rollInitiative(combatantIds, mode, fight);
      return;
    }
    // the players roll their characters' own; the DM's markers go to the app together
    const tokens = this.store.tokens();
    const character = (id: string): boolean => {
      const tokenId = fight.combatants.find((c) => c.id === id)?.token_id;
      return !!(tokenId && tokens.get(tokenId)?.data.characterId);
    };
    const markers = combatantIds.filter((id) => !character(id));
    if (markers.length) this.store.rollInitiative(markers, mode, fight);
    this.promptInitiative(combatantIds.filter(character), mode, fight);
  }
  private promptInitiative(combatantIds: string[], mode: Mode, fight: Fight): void {
    const [id, ...rest] = combatantIds;
    const combatant = fight.combatants.find((c) => c.id === id);
    if (!id || !combatant) return;
    const { name } = combatantFace(combatant, this.store.tokens());
    const commandId = newId();
    this.prompts
      .openTotal({
        title: `${name || 'A combatant'}'s initiative`,
        d20: true,
        save: false,
        send: (entered) =>
          this.store.sendEntered(
            { type: 'initiative.roll', combatant_ids: [id], mode, ...(entered ? { entered } : {}) },
            commandId,
            fight.scene_id,
          ),
      })
      .afterClosed()
      .subscribe((sent) => sent && this.promptInitiative(rest, mode, fight));
  }
  /** a death or concentration save, with real dice when the campaign's players roll their own */
  rollSave(characterId: string, save: 'death' | 'concentration', dc?: number): void {
    const { mode, use, skip } = this.choices.request(characterId, true);
    const body = { type: 'save.roll' as const, character_id: characterId, save, mode, use, skip };
    if (this.store.play().dice !== 'players') {
      this.store.rollSave(body);
      this.choices.rolled(characterId, true);
      return;
    }
    const commandId = newId();
    this.prompts.openTotal({
      title: save === 'death' ? 'Death save' : `Concentration save (DC ${dc ?? '?'})`,
      d20: true,
      save: true,
      send: (entered) =>
        this.store
          .sendEntered({ ...body, ...(entered ? { entered } : {}) }, commandId)
          .pipe(tap(() => this.choices.rolled(characterId, true))),
    });
  }
}
