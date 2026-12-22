import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndCampaignLogFeed } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import {
  DndCampaignLogFiltersComponent,
  DndCampaignLogListComponent,
  logFilterNote,
} from '@ttrpg-ui/features/dnd/campaigns/ui';

/** the panel's tabs; more come (item and spell search) */
export type SheetPanelTab = 'log';
const TABS: readonly { id: SheetPanelTab; label: string }[] = [{ id: 'log', label: 'Log' }];
/** kept in this browser */
const TAB_KEY = 'sheet.side-panel.tab';
const FILTER_KEY = 'sheet.log.filter';

/**
 * The sheet's side panel (docs/vtt/lld-dnd.md, "Campaign log"): tabs of tools beside the sheet, the campaign's log for
 * now. The log here is its campaign entries (a fight's are the table's), read-only but for the viewer's own messages,
 * live from the campaign's stream.
 */
@Component({
  selector: 'lib-dnd-sheet-side-panel',
  imports: [
    DndCampaignLogFiltersComponent,
    DndCampaignLogListComponent,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatTooltipModule,
  ],
  providers: [DndCampaignLogFeed],
  templateUrl: './sheet-side-panel.component.html',
  styleUrl: './sheet-side-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetSidePanelComponent {
  private readonly storage = inject(SharedLocalStorageService);
  protected readonly feed = inject(DndCampaignLogFeed);

  readonly campaignId = input.required<string>();
  readonly dismiss = output<void>();

  protected readonly tabs = TABS;
  protected readonly tabIndex = signal(
    Math.max(
      0,
      TABS.findIndex((t) => t.id === this.storage.getPersistent<SheetPanelTab>(TAB_KEY)),
    ),
  );
  /** what the filters show: campaign entries always, so only the kinds are said */
  protected readonly note = computed(() => logFilterNote({ ...this.feed.filter(), campaignOnly: false }));

  constructor() {
    const saved = this.storage.getPersistent<DndCampaignModels.Log.LogFilter>(FILTER_KEY);
    if (saved && Array.isArray(saved.kinds)) this.feed.filter.set({ kinds: saved.kinds, campaignOnly: true });
    effect(() => {
      const id = this.campaignId();
      untracked(() => this.feed.open(id));
    });
  }

  protected selectTab(index: number): void {
    this.tabIndex.set(index);
    this.storage.setPersistent(TAB_KEY, TABS[index]?.id ?? 'log');
  }

  protected setFilter(filter: DndCampaignModels.Log.LogFilter): void {
    this.storage.setPersistent(FILTER_KEY, filter);
    this.feed.setFilter(filter);
  }
}
