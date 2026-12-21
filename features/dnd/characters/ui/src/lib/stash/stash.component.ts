import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { coinsLine } from '../inventory-dialogs/coins-line';
import { DndRarityFilter, DndRarityFilterComponent, rarityShown } from '../rarity/rarity-filter.component';
import { DndRarityMarkComponent } from '../rarity/rarity-mark.component';

type Item = DndCampaignModels.Inventory.StashItem;
type CatalogItem = DndCharacterModels.Characters.CatalogItemRef;

/**
 * The party's stash: its coins, then its items with their tags, charges and what can be done with each. Anyone in
 * the party moves an item out (`moveLabel`: Take on a sheet, Give on the campaign page), takes one out for good, or
 * puts a new one in; the DMs mark quest items and hide who holds them. Writes are the parent's (outputs)
 */
@Component({
  selector: 'lib-dnd-stash',
  imports: [
    DndRarityFilterComponent,
    DndRarityMarkComponent,
    MatAutocompleteModule,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatTooltipModule,
  ],
  templateUrl: './stash.component.html',
  styleUrl: './stash.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndStashComponent {
  readonly inventory = input.required<DndCampaignModels.Inventory.CampaignInventory>();
  readonly busy = input(false);
  /** the item button's word: Take (to the sheet's character), Give (to any character) */
  readonly moveLabel = input('Take');
  /** the coin button's: Take coins, Give coins */
  readonly coinsLabel = input('Take coins');
  /** catalog items matching what's typed in Add an item */
  readonly matches = input<CatalogItem[]>([]);
  /** one line per item: no tags */
  readonly compact = input(false);

  readonly moveItem = output<Item>();
  readonly removeItem = output<Item>();
  readonly chargesChange = output<{ item: Item; used: number }>();
  readonly questChange = output<{ item: Item; quest: boolean }>();
  readonly holderHiddenChange = output<{ item: Item; hidden: boolean }>();
  readonly takeCoins = output<void>();
  readonly splitCoins = output<void>();
  readonly searched = output<string>();
  readonly addCatalog = output<CatalogItem>();
  readonly addCustom = output<string>();

  protected readonly rarity = signal<DndRarityFilter>([]);
  protected readonly search = signal('');
  protected readonly coinsLine = coinsLine;
  protected readonly hasCoins = computed(() => Object.values(this.inventory().currency).some((n) => (n ?? 0) > 0));
  protected readonly shown = computed(() =>
    this.inventory().items.filter((item) => rarityShown(this.rarity(), item.rarity)),
  );

  protected name(item: Item): string {
    return item.custom_name ?? item.item_name ?? '?';
  }

  /** "Wand", "Potion" */
  protected kind(item: Item): string {
    const kind = item.subcategory || item.category;
    return kind ? titleWords(kind) : '';
  }

  protected onSearch(term: string): void {
    this.search.set(term);
    this.searched.emit(term.trim());
  }

  protected onPick(item: CatalogItem): void {
    this.search.set('');
    this.addCatalog.emit(item);
  }

  protected onCustom(): void {
    const name = this.search().trim();
    if (!name) return;
    this.search.set('');
    this.addCustom.emit(name);
  }

  protected optionLabel(item: CatalogItem): string {
    return `${item.name} (${item.source_slug.replaceAll('_', ' ')}, ${item.dnd_version_year})`;
  }
}
