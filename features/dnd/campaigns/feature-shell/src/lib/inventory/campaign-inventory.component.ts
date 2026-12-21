import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndGroupInventory } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndInventoryDialogs, DndQuestItemsComponent, DndStashComponent } from '@ttrpg-ui/features/dnd/characters/ui';

type StashItem = DndCampaignModels.Inventory.StashItem;

/**
 * The campaign page's group inventory (docs/vtt/lld-dnd.md, "Group inventory"): the party's stash and coins, given
 * to any character, split among them, and the quest items. Live, as on the sheet
 */
@Component({
  selector: 'lib-dnd-campaign-inventory',
  imports: [DndQuestItemsComponent, DndStashComponent],
  providers: [DndGroupInventory],
  templateUrl: './campaign-inventory.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignInventoryComponent {
  readonly campaignId = input.required<string>();

  protected readonly group = inject(DndGroupInventory);
  private readonly dialogs = inject(DndInventoryDialogs);
  private readonly confirm = inject(SharedConfirmService);
  private readonly characters = inject(DndCharacterApiService);

  protected readonly search = signal('');
  protected readonly matches = rxResource({
    params: () => this.search(),
    stream: ({ params }) => (params.length >= 2 ? this.characters.searchItems(params) : of([])),
  });

  constructor() {
    effect(() => this.group.connect(this.campaignId()));
  }

  private targets() {
    return (this.group.inventory()?.characters ?? []).map((c) => ({
      value: c.id,
      label: c.owner_username ? `${c.name} (${c.owner_username})` : c.name,
    }));
  }

  private name(item: StashItem): string {
    return item.custom_name ?? item.item_name ?? 'the item';
  }

  protected giveItem(item: StashItem): void {
    const targets = this.targets();
    if (!targets.length) return;
    const name = this.name(item);
    this.dialogs
      .moveItem({
        title: `Give ${name} from the stash`,
        itemName: name,
        quantity: item.quantity,
        whole: !!item.charges_max,
        targets,
        action: 'Give',
      })
      .subscribe((choice) => {
        if (!choice) return;
        this.group.move({ item_id: item.id, from: 'stash', to: choice.to, quantity: choice.quantity }).subscribe();
      });
  }

  protected giveCoins(): void {
    const stash = this.group.inventory();
    const targets = this.targets();
    if (!stash || !targets.length) return;
    this.dialogs
      .moveCoins({ title: 'Give coins from the stash', available: stash.currency, targets, action: 'Give' })
      .subscribe((choice) => {
        if (!choice) return;
        this.group.moveCoins({ from: 'stash', to: choice.to, currency: choice.currency }).subscribe();
      });
  }

  protected split(): void {
    const stash = this.group.inventory();
    if (!stash) return;
    this.dialogs
      .split({ currency: stash.currency, characters: stash.characters })
      .subscribe((shares) => shares && this.group.split(shares).subscribe());
  }

  protected updateStash(itemId: string, fields: DndCampaignModels.Inventory.StashItemFields): void {
    this.group.updateStashItem(itemId, fields).subscribe();
  }

  protected addToStash(fields: DndCampaignModels.Inventory.StashItemFields): void {
    this.search.set('');
    this.group.addToStash(fields).subscribe();
  }

  protected removeFromStash(item: StashItem): void {
    this.confirm
      .ask({
        title: `Take ${this.name(item)} out of the stash?`,
        message: 'It goes for good. To hand it to someone, use Give instead.',
        confirm: 'Take it out',
        danger: true,
      })
      .subscribe((yes) => yes && this.group.removeFromStash(item.id).subscribe());
  }

  protected hideHolder(quest: DndCampaignModels.Inventory.QuestItem, hidden: boolean): void {
    if (quest.held_by === 'stash') {
      this.updateStash(quest.id, { holder_hidden: hidden });
      return;
    }
    if (!quest.character_id) return;
    this.characters.updateItem(quest.character_id, quest.id, { holder_hidden: hidden }).subscribe({
      next: () => this.group.load(),
      error: () => this.group.load(),
    });
  }
}
