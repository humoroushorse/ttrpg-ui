import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type Filter = DndCampaignModels.Log.LogFilter;
type Kind = DndCampaignModels.Log.LogKind;

/** "Showing rolls only", "Showing chat and rolls, outside fights"; null when everything shows */
export function logFilterNote(filter: Filter): string | null {
  const labels = DndCampaignModels.Log.LOG_KIND_LABELS;
  const kinds = filter.kinds.map((k) => labels[k].label.toLowerCase());
  const named = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} and ${kinds.at(-1)}` : kinds[0];
  if (named && filter.campaignOnly) return `Showing ${named}, outside fights`;
  if (named) return `Showing ${named} only`;
  return filter.campaignOnly ? 'Showing campaign entries only' : null;
}

/**
 * The log's filter menu: each kind on or off, and the fight's entries left out. Filled while anything is hidden,
 * so it shows at a glance; the menu stays open while ticking, and Show everything resets it.
 */
@Component({
  selector: 'lib-dnd-campaign-log-filters',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './campaign-log-filters.component.html',
  styleUrl: './campaign-log-filters.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignLogFiltersComponent {
  readonly filter = input<Filter>(DndCampaignModels.Log.LOG_FILTER_ALL);
  /** the table shows the fight's entries; the sheet only campaign entries, so it hides the choice */
  readonly fightChoice = input(true);
  readonly filterChange = output<Filter>();

  protected readonly kinds = DndCampaignModels.Log.LOG_KINDS.map((kind) => ({
    kind,
    ...DndCampaignModels.Log.LOG_KIND_LABELS[kind],
  }));
  protected readonly filtering = computed(() => logFilterNote(this.filter()) !== null);

  /** none ticked means every kind, so each shows ticked then */
  protected shown(kind: Kind): boolean {
    const kinds = this.filter().kinds;
    return !kinds.length || kinds.includes(kind);
  }

  protected toggle(kind: Kind, event: Event): void {
    event.stopPropagation();
    const all = DndCampaignModels.Log.LOG_KINDS;
    const shown = all.filter((k) => this.shown(k) !== (k === kind));
    // every kind, or none (nothing to show), both mean no filter
    this.filterChange.emit({ ...this.filter(), kinds: shown.length === all.length || !shown.length ? [] : shown });
  }

  protected toggleFights(event: Event): void {
    event.stopPropagation();
    this.filterChange.emit({ ...this.filter(), campaignOnly: !this.filter().campaignOnly });
  }

  protected showEverything(): void {
    this.filterChange.emit(DndCampaignModels.Log.LOG_FILTER_ALL);
  }
}
