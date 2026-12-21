import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type Rarity = DndCampaignModels.Inventory.Rarity;

/** The rarities shown; none: any rarity */
export type DndRarityFilter = Rarity[];

/**
 * Shows an inventory's items of the rarities picked, any number of them: chips where there's room, Any rarity
 * clearing them; a select of several choices on a narrow list (the host's own width)
 */
@Component({
  selector: 'lib-dnd-rarity-filter',
  imports: [MatChipsModule, MatFormFieldModule, MatSelectModule],
  templateUrl: './rarity-filter.component.html',
  styleUrl: './rarity-filter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndRarityFilterComponent {
  readonly value = model<DndRarityFilter>([]);
  protected readonly rarities = DndCampaignModels.Inventory.RARITIES;
  protected readonly label = titleWords;

  protected onChips(change: MatChipListboxChange): void {
    const picked = (change.value as (Rarity | 'any')[] | undefined) ?? [];
    // Any rarity picked last clears the rest; a rarity picked clears Any
    this.value.set(picked.at(-1) === 'any' ? [] : (picked.filter((r) => r !== 'any') as Rarity[]));
  }

  protected onSelect(change: MatSelectChange): void {
    this.value.set((change.value as Rarity[] | undefined) ?? []);
  }

  protected chipValue(): (Rarity | 'any')[] {
    return this.value().length ? this.value() : ['any'];
  }
}

/** Whether an item of this rarity shows under the filter */
export function rarityShown(filter: DndRarityFilter, rarity: string | null | undefined): boolean {
  const known = DndCampaignModels.Inventory.rarityOf(rarity);
  return !filter.length || (!!known && filter.includes(known));
}
