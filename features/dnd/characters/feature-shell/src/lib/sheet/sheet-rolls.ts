import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCampaignLogApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import {
  buildOfflineRoll,
  DndOfflineCopies,
  DndRollChoices,
  DndRollSituation,
  offlineDice,
  offlineEntry,
  OfflineBuilt,
  rollOffline,
} from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { SharedPwaService } from '@ttrpg-ui/shared/pwa/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { LogAddDie, LogDamagePick, LogDamageRoll } from '@ttrpg-ui/features/dnd/campaigns/ui';
import { DndSheetRollPromptService, parseDice, sheetRollTitle } from '@ttrpg-ui/features/dnd/play/ui';
import { DndSheetPanel } from './sheet-panel';
import { DndSheetRollPreviewDialogComponent } from './sheet-roll-preview-dialog.component';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Request = Omit<DndCampaignModels.Log.SheetRollRequest, 'mode' | 'character_id'>;
type Dice = DndCampaignModels.Campaigns.DiceSetting;

/** Show modifiers instead of rolling (a table without the app's dice), in this browser */
const SHOW_KEY = 'sheet.rolls.show-modifiers';

/**
 * The sheet's rolls (docs/vtt/lld-dnd.md, "Rolls"): the server builds each from the sheet and writes it to the
 * campaign's log, or with no campaign the character's own (DECISIONS.md, "The sheet stands alone"), and the side
 * panel's Rolls tab shows the last one. The choices for the next roll are DndRollChoices, the table's too. Provided
 * by the character page, which says whose rolls they are; the Roll buttons show only while it does.
 */
/** what a roll's card has to press: "Roll damage", "Add Bardic Inspiration" */
function cardOffers(entry: Entry): string[] {
  const payload = entry.payload;
  const damage = payload.kind === 'attack' && payload.damage && !payload.damage_entry_id ? ['Roll damage'] : [];
  const dice = payload.damage_entry_id ? [] : (payload.optional ?? []).map((die) => `Add ${die.label}`);
  return [...damage, ...dice];
}

@Injectable()
export class DndSheetRolls {
  private readonly api = inject(DndCampaignLogApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly panel = inject(DndSheetPanel);
  private readonly dialog = inject(MatDialog);
  private readonly prompts = inject(DndSheetRollPromptService);
  private readonly copies = inject(DndOfflineCopies);
  private readonly pwa = inject(SharedPwaService);
  /** set by the page: the stored sheet and the speaker's name, for rolls offline */
  readonly offlineSheet = signal<{ sheet: DndCharacterModels.Sheet.CharacterSheet; name: string } | null>(null);
  /** the rolls made offline on this device, newest first (never sent) */
  readonly offlineRolls = signal<Entry[]>([]);
  readonly choices = inject(DndRollChoices);

  /**
   * Set by the page: the character, its campaign (null: none, so rolls go to its own log), and whether the viewer
   * may roll for it: in a campaign its owner or a DM, else whoever may edit it, while the sheet shows its current
   * level (the one the server rolls). An attack card's damage needs only the character: the server checks the card
   */
  readonly target = signal<{
    characterId: string;
    campaignId: string | null;
    mayRoll: boolean;
    /** who rolls: the campaign's setting, or with none the character's own */
    dice: Dice;
    /** with no campaign, the viewer owns it and so picks who rolls its dice */
    canSetDice: boolean;
  } | null>(null);
  /** with real dice a roll asks for what was rolled at the table */
  readonly realDice = computed(() => this.target()?.dice === 'players');
  /** set by the page: saves the character's own Dice */
  setDice: (dice: Dice) => void = () => undefined;
  readonly enabled = computed(() => !!this.target()?.mayRoll);
  /**
   * With no campaign, whoever may roll for the character may roll any attack card's damage in its own log (as a DM
   * may in a campaign's): the log list's `dm`
   */
  readonly mayRollAnyDamage = computed(() => this.enabled() && !this.target()?.campaignId);
  /** the character the viewer rolls for; null while they may not */
  private readonly roller = computed(() => {
    const target = this.target();
    return target?.mayRoll ? target.characterId : null;
  });
  readonly busy = signal(false);
  /** the character's Use and Skip for its next roll */

  /** a roll button shows what to add instead of rolling */
  readonly showModifiers = signal(this.storage.getPersistent<boolean>(SHOW_KEY) === true);

  /** bumped after a roll and a change to its play (an effect, a rest, a cast): the strip reads the situation again */
  readonly changed = signal(0);
  /** set by what shows the situation (the header's button, at idle; the Rolls tab), so the page's requests go first */
  readonly situationWanted = signal(false);
  /** "Affecting your rolls", read again after each roll and change to its play (a spent die, Bless ended) */
  readonly situation = inject(DndRollSituation);
  /** set by the page: the sheet again, after an Always on switch changes its attack rows (True Strike) */
  reloadSheet: () => void = () => undefined;
  /** the last roll made from this page, for the Rolls tab */
  readonly lastRoll = signal<Entry | null>(null);
  /** the roll a die was last added to, after the roll */
  readonly dieAdded = signal<Entry | null>(null);

  constructor() {
    this.situation.follow(this.roller, this.situationWanted, this.changed);
  }

  setShowModifiers(show: boolean): void {
    this.showModifiers.set(show);
    this.storage.setPersistent(SHOW_KEY, show);
  }

  /** `attack`: the attack whose damage it is, for the real-dice prompt's title */
  roll(request: Request, attackName?: string): void {
    const sheetId = this.target()?.characterId;
    const characterId = this.roller() ?? undefined;
    if (!sheetId || this.busy() || (!request.parent_entry_id && !characterId)) return;
    const d20 = request.kind !== 'damage';
    const body: DndCampaignModels.Log.SheetRollRequest = {
      ...request,
      ...(request.parent_entry_id ? {} : { character_id: characterId }),
      ...this.choices.request(characterId, d20),
    };
    if (!this.pwa.online()) {
      this.rollSheetOffline(sheetId, request, characterId, d20);
      return;
    }
    this.busy.set(true);
    if (this.showModifiers() && !request.parent_entry_id) {
      this.showPreview(sheetId, body);
      return;
    }
    if (this.realDice()) {
      this.askTotal(sheetId, body, characterId, sheetRollTitle(request, attackName));
      return;
    }
    this.api.characterRoll(sheetId, body, newId()).subscribe({
      next: (entry) => {
        this.busy.set(false);
        this.rolled(entry, characterId, d20);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }

  /** real dice: the prompt sends what was told (or Roll for me), one Op-Id however often it's sent again */
  private askTotal(
    sheetId: string,
    body: DndCampaignModels.Log.SheetRollRequest,
    characterId: string | undefined,
    title: string,
  ): void {
    const opId = newId();
    const d20 = body.kind !== 'damage';
    this.prompts
      .openTotal({
        title,
        d20,
        save: body.kind === 'save',
        send: (entered) =>
          this.api
            .characterRoll(sheetId, entered ? { ...body, entered } : body, opId)
            .pipe(tap((entry) => this.rolled(entry, characterId, d20))),
      })
      .afterClosed()
      .subscribe(() => this.busy.set(false));
  }

  /** offline: built from the stored sheet and situation, rolled here, kept on the device */
  private rollSheetOffline(sheetId: string, request: Request, characterId: string | undefined, d20: boolean): void {
    const stored = this.offlineSheet();
    const resource = this.situation.situation;
    const situation = resource.hasValue() ? resource.value() : null;
    // an attack card's damage: that attack, critical after its natural 20
    const parent = request.parent_entry_id
      ? this.offlineRolls().find((e) => e.id === request.parent_entry_id)
      : undefined;
    const full: Request = parent ? { ...request, attack: parent.payload.sheet?.attack } : request;
    const critical = !!parent && DndCampaignModels.Log.naturalD20(parent) === 20;
    const choices = this.choices.request(characterId, d20);
    const built = stored
      ? buildOfflineRoll(stored.sheet, situation, {
          request: full,
          mode: choices.mode ?? 'normal',
          use: choices.use ?? [],
          skip: choices.skip ?? [],
          critical,
        })
      : null;
    if (!stored || !built) {
      this.notifications.open({ message: "Offline, this sheet can't roll that", state: 'warning' }).subscribe();
      return;
    }
    const entry = this.keepOffline(sheetId, stored.name, built, full);
    if (parent) {
      this.offlineRolls.update((rolls) =>
        rolls.map((e) => (e.id === parent.id ? { ...e, payload: { ...e.payload, damage_entry_id: entry.id } } : e)),
      );
    }
    this.rolled(entry, characterId, d20);
  }

  /** an offline roll rolled, listed and kept on the device */
  private keepOffline(sheetId: string, name: string, built: OfflineBuilt, request: Request): Entry {
    const asOf = this.copies.shownFromCopy().get(sheetId) ?? Date.now();
    const die = (sides: number): number => 1 + Math.floor(Math.random() * sides);
    const entry = offlineEntry(sheetId, name, built, rollOffline(built, die), asOf, request);
    this.offlineRolls.update((rolls) => [entry, ...rolls]);
    void this.copies.addRoll({ id: entry.id, characterId: sheetId, rolledAt: Date.now(), entry });
    if (built.kind === 'dice') {
      this.lastRoll.set(entry);
      this.panel.showRoll();
      this.announcer.announce(`Rolled offline: ${entry.payload.total ?? ''}`, 'polite');
    }
    return entry;
  }

  /** the dice line offline: rolled here from the stored sheet's @DEX and the like, kept on the device */
  rollDiceOffline(characterId: string, expression: string): void {
    const stored = this.offlineSheet();
    const parsed = parseDice(expression);
    const built = stored && parsed.terms ? offlineDice(parsed.terms, stored.sheet) : null;
    if (!stored || !built) {
      this.notifications.open({ message: "Offline, this sheet can't roll that", state: 'warning' }).subscribe();
      return;
    }
    this.keepOffline(characterId, stored.name, built, {} as Request);
  }

  /** the character's offline rolls on this device, read when its page opens */
  loadOfflineRolls(characterId: string): void {
    void this.copies.rolls(characterId).then((rolls) => this.offlineRolls.set(rolls.map((r) => r.entry)));
  }

  private rolled(entry: Entry, characterId: string | undefined, d20: boolean): void {
    this.choices.rolled(characterId, d20);
    this.changed.update((n) => n + 1);
    this.lastRoll.set(entry);
    this.panel.showRoll();
    // the side panel may be closed: the result is said either way, with what its card offers, so a screen reader
    // knows to go to Your last roll (focus stays on the button pressed)
    const result = entry.payload.outcome ?? entry.payload.total ?? '';
    const offers = cardOffers(entry);
    const then = offers.length ? ` On its card in Your last roll: ${offers.join(', ')}.` : '';
    this.announcer.announce(`${entry.payload.purpose ?? 'Roll'}: ${result}.${then}`, 'polite');
  }

  addDie(add: LogAddDie): void {
    this.api.addToRoll(add.characterId, add.entryId, add.key).subscribe({
      next: (entry) => {
        if (this.lastRoll()?.id === entry.id) this.lastRoll.set(entry);
        this.dieAdded.set(entry);
        this.changed.update((n) => n + 1);
        this.announcer.announce(`${entry.payload.purpose ?? 'Roll'}: ${entry.payload.total ?? ''}`, 'polite');
      },
      error: (error: unknown) => {
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }
  rememberDamage(pick: LogDamagePick): void {
    this.choices.remember(pick.key, pick.grip, pick.damageType);
  }
  /** an attack card's Roll damage; its grip and damage type are kept for that attack's next one */
  rollDamage(roll: LogDamageRoll): void {
    this.choices.remember(roll.key, roll.grip, roll.damageType);
    this.roll(
      {
        kind: 'damage',
        parent_entry_id: roll.entryId,
        grip: roll.grip,
        ...(roll.damageType ? { damage_type: roll.damageType } : {}),
      },
      roll.attackName,
    );
  }

  private showPreview(characterId: string, body: DndCampaignModels.Log.SheetRollRequest): void {
    this.api.characterPreview(characterId, body).subscribe({
      next: (preview) => {
        this.busy.set(false);
        this.dialog.open(DndSheetRollPreviewDialogComponent, {
          data: preview,
          ariaLabel: preview.purpose,
          width: '26rem',
          maxWidth: '95vw',
        });
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }
}
