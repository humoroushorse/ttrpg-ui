import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCampaignLogApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterPlayApiService, DndRollChoices } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { LogDamageRoll } from '@ttrpg-ui/features/dnd/campaigns/ui';
import { DndSheetPanel } from './sheet-panel';
import { DndSheetRollPreviewDialogComponent } from './sheet-roll-preview-dialog.component';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Request = Omit<DndCampaignModels.Log.SheetRollRequest, 'mode' | 'character_id'>;

/** Show modifiers instead of rolling (a table without the app's dice), in this browser */
const SHOW_KEY = 'sheet.rolls.show-modifiers';

/**
 * The sheet's rolls (docs/vtt/lld-dnd.md, "Rolls"): the server builds each from the sheet and writes it to the
 * campaign's log, or with no campaign the character's own (DECISIONS.md, "The sheet stands alone"), and the side
 * panel's Rolls tab shows the last one. The choices for the next roll are DndRollChoices, the table's too. Provided
 * by the character page, which says whose rolls they are; the Roll buttons show only while it does.
 */
@Injectable()
export class DndSheetRolls {
  private readonly api = inject(DndCampaignLogApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly play = inject(DndCharacterPlayApiService);
  private readonly panel = inject(DndSheetPanel);
  private readonly dialog = inject(MatDialog);
  readonly choices = inject(DndRollChoices);

  /**
   * Set by the page: the character, its campaign (null: none, so rolls go to its own log), and whether the viewer
   * may roll for it: in a campaign its owner or a DM, else whoever may edit it, while the sheet shows its current
   * level (the one the server rolls). An attack card's damage needs only the character: the server checks the card
   */
  readonly target = signal<{ characterId: string; campaignId: string | null; mayRoll: boolean } | null>(null);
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
  readonly shownChoices = computed(() => this.choices.of(this.roller()));

  /** a roll button shows what to add instead of rolling */
  readonly showModifiers = signal(this.storage.getPersistent<boolean>(SHOW_KEY) === true);

  /** bumped after a roll and a change to its play (an effect, a rest, a cast): the strip reads the situation again */
  readonly changed = signal(0);
  /** set by what shows the situation (the header's button, at idle; the Rolls tab), so the page's requests go first */
  readonly situationWanted = signal(false);
  /** "Affecting your rolls", read again after each roll and effect change (a spent die, Bless ended) */
  readonly situation = rxResource({
    params: () => {
      const characterId = this.roller();
      return characterId && this.situationWanted() ? { characterId, changed: this.changed() } : undefined;
    },
    stream: ({ params }) => this.play.situation(params.characterId),
  });
  /** how many things change the next rolls: bonuses, conditions' modes, exhaustion */
  readonly situationCount = computed(() => {
    if (!this.situation.hasValue()) return 0;
    const situation = this.situation.value();
    return situation.bonuses.length + situation.modes.length + (situation.exhaustion ? 1 : 0);
  });
  /** set by the page: the sheet again, after an Always on switch changes its attack rows (True Strike) */
  reloadSheet: () => void = () => undefined;
  /** the last roll made from this page, for the Rolls tab */
  readonly lastRoll = signal<Entry | null>(null);

  setShowModifiers(show: boolean): void {
    this.showModifiers.set(show);
    this.storage.setPersistent(SHOW_KEY, show);
  }

  toggleUse(key: string): void {
    const characterId = this.roller();
    if (characterId) this.choices.toggleUse(characterId, key);
  }

  toggleSkip(key: string): void {
    const characterId = this.roller();
    if (characterId) this.choices.toggleSkip(characterId, key);
  }

  roll(request: Request): void {
    const sheetId = this.target()?.characterId;
    const characterId = this.roller() ?? undefined;
    if (!sheetId || this.busy() || (!request.parent_entry_id && !characterId)) return;
    const d20 = request.kind !== 'damage';
    const body: DndCampaignModels.Log.SheetRollRequest = {
      ...request,
      ...(request.parent_entry_id ? {} : { character_id: characterId }),
      ...this.choices.request(characterId, d20),
    };
    this.busy.set(true);
    if (this.showModifiers() && !request.parent_entry_id) {
      this.showPreview(sheetId, body);
      return;
    }
    this.api.characterRoll(sheetId, body, newId()).subscribe({
      next: (entry) => {
        this.busy.set(false);
        this.choices.rolled(characterId, d20);
        this.changed.update((n) => n + 1);
        this.lastRoll.set(entry);
        this.panel.showRoll();
        // the side panel may be closed: the result is said either way
        this.announcer.announce(`${entry.payload.purpose ?? 'Roll'}: ${entry.payload.total ?? ''}`, 'polite');
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }

  /** an attack card's Roll damage; its grip and damage type are kept for that attack's next one */
  rollDamage(roll: LogDamageRoll): void {
    this.choices.remember(roll.key, roll.grip, roll.damageType);
    this.roll({
      kind: 'damage',
      parent_entry_id: roll.entryId,
      grip: roll.grip,
      ...(roll.damageType ? { damage_type: roll.damageType } : {}),
    });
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
