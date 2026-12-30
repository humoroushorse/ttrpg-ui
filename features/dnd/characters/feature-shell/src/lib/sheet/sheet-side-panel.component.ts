import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndCampaignLogFeed, DndCharacterLogFeed } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import {
  DndCampaignLogFiltersComponent,
  DndCampaignLogListComponent,
  logFilterNote,
} from '@ttrpg-ui/features/dnd/campaigns/ui';
import { DndSheetPanel, type SheetPanelTab } from './sheet-panel';
import { DndSheetRolls } from './sheet-rolls';
import { DndSheetRollsTabComponent } from './sheet-rolls-tab.component';
/** Rolls only for whoever may roll for the character */
const TABS: readonly { id: SheetPanelTab; label: string }[] = [
  { id: 'rolls', label: 'Rolls' },
  { id: 'log', label: 'Log' },
];
/** kept in this browser */
const FILTER_KEY = 'sheet.log.filter';

/**
 * The sheet's side panel (docs/vtt/lld-dnd.md, "Campaign log"): tabs of tools beside the sheet, its rolls and a log.
 * In a campaign the log is its campaign entries (a fight's are the table's), read-only but for the viewer's own
 * messages, live from the campaign's stream. With no campaign it's the character's own log, the rolls made from its
 * sheet, read again after each roll made here (DECISIONS.md, "The sheet stands alone").
 */
@Component({
  selector: 'lib-dnd-sheet-side-panel',
  imports: [
    DndCampaignLogFiltersComponent,
    DndCampaignLogListComponent,
    DndSheetRollsTabComponent,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatTooltipModule,
  ],
  providers: [DndCampaignLogFeed, DndCharacterLogFeed],
  templateUrl: './sheet-side-panel.component.html',
  styleUrl: './sheet-side-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetSidePanelComponent {
  private readonly storage = inject(SharedLocalStorageService);
  private readonly panel = inject(DndSheetPanel);
  protected readonly feed = inject(DndCampaignLogFeed);
  protected readonly ownLog = inject(DndCharacterLogFeed);
  /** the page's: an attack card's Roll damage */
  protected readonly rolls = inject(DndSheetRolls);

  /** null: the character has no campaign, so the log is its own */
  readonly campaignId = input.required<string | null>();
  readonly characterId = input.required<string>();
  readonly dismiss = output<void>();

  protected readonly tabs = computed(() => TABS.filter((t) => t.id !== 'rolls' || this.rolls.enabled()));
  /** the panel's tab, or the first when it isn't shown */
  protected readonly tabIndex = computed(() =>
    Math.max(
      0,
      this.tabs().findIndex((t) => t.id === this.panel.tab()),
    ),
  );
  /** what the filters show: campaign entries always, so only the kinds are said */
  protected readonly note = computed(() => logFilterNote({ ...this.feed.filter(), campaignOnly: false }));

  constructor() {
    const saved = this.storage.getPersistent<DndCampaignModels.Log.LogFilter>(FILTER_KEY);
    if (saved && Array.isArray(saved.kinds)) this.feed.filter.set({ kinds: saved.kinds, campaignOnly: true });
    effect(() => {
      const campaignId = this.campaignId();
      const characterId = this.characterId();
      untracked(() => {
        if (campaignId) this.feed.open(campaignId);
        else {
          this.feed.close();
          this.ownLog.open(characterId);
        }
      });
    });
    // the own log isn't streamed: a roll made here is read in
    effect(() => {
      if (this.rolls.lastRoll() && !this.campaignId()) untracked(() => this.ownLog.refresh());
    });
    effect(() => {
      const changed = this.rolls.dieAdded();
      if (changed && !this.campaignId()) untracked(() => this.ownLog.replace(changed));
    });
  }

  protected selectTab(index: number): void {
    this.panel.selectTab(this.tabs()[index]?.id ?? 'log');
  }

  protected setFilter(filter: DndCampaignModels.Log.LogFilter): void {
    this.storage.setPersistent(FILTER_KEY, filter);
    this.feed.setFilter(filter);
  }
}
