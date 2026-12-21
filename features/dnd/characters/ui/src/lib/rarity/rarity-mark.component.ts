import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { titleWords } from '@ttrpg-ui/shared/util';

/**
 * An item's rarity in words, with its color's mark before it ("● Very Rare"). The mark is hidden from screen
 * readers: the word says it. A rarity outside the usual ones (varies, unique) is its word alone
 */
@Component({
  selector: 'lib-dnd-rarity-mark',
  template: `@if (known(); as rarity) {
      <span class="rarity-mark" [attr.data-rarity]="rarity" aria-hidden="true"></span>
    }
    {{ label() }}`,
  styleUrl: './rarity-mark.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndRarityMarkComponent {
  readonly rarity = input.required<string>();
  protected readonly known = computed(() => DndCampaignModels.Inventory.rarityOf(this.rarity()));
  protected readonly label = computed(() => titleWords(this.rarity()));
}
