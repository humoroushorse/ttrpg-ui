import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCampaignLogApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndRollChoices, DndRollSituationApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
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
 * campaign's log, and the side panel's Rolls tab shows the last one. The choices for the next roll are
 * DndRollChoices, the table's too. Provided by the character page, which says where rolls go; the Roll buttons show
 * only while it does.
 */
@Injectable()
export class DndSheetRolls {
  private readonly api = inject(DndCampaignLogApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly situationApi = inject(DndRollSituationApiService);
  private readonly panel = inject(DndSheetPanel);
  private readonly dialog = inject(MatDialog);
  readonly choices = inject(DndRollChoices);

  /**
   * Set by the page: the character's campaign, where an attack card's damage goes; and the character, when the
   * viewer may roll for it (its owner or a DM) and the sheet shows its current level, the one the server rolls
   */
  readonly target = signal<{ campaignId: string; characterId: string | null } | null>(null);
  readonly enabled = computed(() => !!this.target()?.characterId);
  readonly busy = signal(false);
  /** the character's Use and Skip for its next roll */
  readonly shownChoices = computed(() => this.choices.of(this.target()?.characterId));

  /** a roll button shows what to add instead of rolling */
  readonly showModifiers = signal(this.storage.getPersistent<boolean>(SHOW_KEY) === true);

  /** bumped after a roll and an effect change, so the strip reads the situation again */
  readonly changed = signal(0);
  /** set by what shows the situation (the header's button, at idle; the Rolls tab), so the page's requests go first */
  readonly situationWanted = signal(false);
  /** "Affecting your rolls", read again after each roll and effect change (a spent die, Bless ended) */
  readonly situation = rxResource({
    params: () => {
      const target = this.target();
      return target?.characterId && this.situationWanted()
        ? { campaignId: target.campaignId, characterId: target.characterId, changed: this.changed() }
        : undefined;
    },
    stream: ({ params }) => this.situationApi.situation(params.campaignId, params.characterId),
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
    const characterId = this.target()?.characterId;
    if (characterId) this.choices.toggleUse(characterId, key);
  }

  toggleSkip(key: string): void {
    const characterId = this.target()?.characterId;
    if (characterId) this.choices.toggleSkip(characterId, key);
  }

  roll(request: Request): void {
    const target = this.target();
    if (!target || this.busy() || (!request.parent_entry_id && !target.characterId)) return;
    const characterId = target.characterId ?? undefined;
    const d20 = request.kind !== 'damage';
    const body: DndCampaignModels.Log.SheetRollRequest = {
      ...request,
      ...(request.parent_entry_id ? {} : { character_id: characterId }),
      ...this.choices.request(characterId, d20),
    };
    this.busy.set(true);
    if (this.showModifiers() && !request.parent_entry_id) {
      this.showPreview(target.campaignId, body);
      return;
    }
    this.api.rollFromSheet(target.campaignId, body, newId()).subscribe({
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

  private showPreview(campaignId: string, body: DndCampaignModels.Log.SheetRollRequest): void {
    this.api.previewFromSheet(campaignId, body).subscribe({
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
