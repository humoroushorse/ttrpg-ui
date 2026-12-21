import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { of } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndGroupInventory } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import {
  DndInventoryDialogs,
  DndInventoryTarget,
  DndQuestItemsComponent,
  DndStashComponent,
} from '@ttrpg-ui/features/dnd/characters/ui';
import { DndInventoryComponent } from '../inventory/inventory.component';
import { DndSheetDensity } from './sheet-layout';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Item = DndCharacterModels.Characters.CharacterItem;
type StashItem = DndCampaignModels.Inventory.StashItem;
type View = 'mine' | 'group' | 'quest';

/**
 * The sheet's Inventory tab (docs/vtt/lld-dnd.md, "Group inventory"): in a campaign, Mine, Group (the party's stash)
 * and Quest items; outside one, the character's own items. Live: another member's change reads the stash again,
 * and the character's items when it was in it. `changed` asks the page to read the character again
 */
@Component({
  selector: 'lib-dnd-sheet-inventory',
  imports: [
    DndInventoryComponent,
    DndQuestItemsComponent,
    DndStashComponent,
    FormField,
    MatButtonModule,
    MatButtonToggleModule,
  ],
  providers: [DndGroupInventory],
  templateUrl: './sheet-inventory.component.html',
  styleUrl: './sheet-inventory.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetInventoryComponent {
  readonly character = input.required<Character>();
  readonly canEdit = input(false);
  readonly changed = output<void>();

  protected readonly group = inject(DndGroupInventory);
  protected readonly density = inject(DndSheetDensity);
  private readonly dialogs = inject(DndInventoryDialogs);
  private readonly confirm = inject(SharedConfirmService);
  private readonly characters = inject(DndCharacterApiService);

  protected readonly campaignId = computed(() => this.character().campaign_id);
  protected readonly view = signal<{ view: View }>({ view: 'mine' });
  protected readonly viewForm = form(this.view);
  protected readonly shownView = computed<View>(() => (this.campaignId() ? this.view().view : 'mine'));

  protected readonly search = signal('');
  protected readonly matches = rxResource({
    params: () => this.search(),
    stream: ({ params }) => (params.length >= 2 ? this.characters.searchItems(params) : of([])),
  });

  constructor() {
    effect(() => this.group.connect(this.campaignId()));
    const others = this.group.othersChanged.subscribe((event) => {
      if (!event.character_ids || event.character_ids.includes(this.character().id)) this.changed.emit();
    });
    inject(DestroyRef).onDestroy(() => others.unsubscribe());
  }

  private name(item: { custom_name: string | null; item_name: string | null }): string {
    return item.custom_name ?? item.item_name ?? 'the item';
  }

  /** the other characters, and (to put in) the stash */
  private targets(withStash: boolean): DndInventoryTarget[] {
    const others = (this.group.inventory()?.characters ?? [])
      .filter((c) => c.id !== this.character().id)
      .map((c) => ({ value: c.id, label: c.owner_username ? `${c.name} (${c.owner_username})` : c.name }));
    return withStash ? [{ value: 'stash', label: 'The group (stash)' }, ...others] : others;
  }

  /** Give… (to another character) or To the group: how many, then the move */
  protected giveItem(item: Item, to: 'stash' | null): void {
    const targets = to ? [{ value: 'stash', label: 'The group (stash)' }] : this.targets(false);
    if (!targets.length) return;
    const name = this.name(item);
    this.dialogs
      .moveItem({
        title: to ? `Put ${name} in the stash` : `Give ${name}`,
        itemName: name,
        quantity: item.quantity,
        whole: !!item.charges_max,
        targets,
        action: to ? 'Put in' : 'Give',
      })
      .subscribe((choice) => {
        if (!choice) return;
        const move = { item_id: item.id, from: this.character().id, to: choice.to, quantity: choice.quantity };
        this.group.move(move).subscribe(() => this.changed.emit());
      });
  }

  /** Take: from the stash to this character */
  protected takeItem(item: StashItem): void {
    const name = this.name(item);
    this.dialogs
      .moveItem({
        title: `Take ${name} from the stash`,
        itemName: name,
        quantity: item.quantity,
        whole: !!item.charges_max,
        targets: [{ value: this.character().id, label: this.character().name }],
        action: 'Take',
      })
      .subscribe((choice) => {
        if (!choice) return;
        const move = { item_id: item.id, from: 'stash', to: choice.to, quantity: choice.quantity };
        this.group.move(move).subscribe(() => this.changed.emit());
      });
  }

  /** Put coins in the stash (to 'stash'), or Give coins… to another character (null) */
  protected coinsTo(to: 'stash' | null): void {
    const targets = to ? [{ value: 'stash', label: 'The group (stash)' }] : this.targets(false);
    if (!targets.length) return;
    this.dialogs
      .moveCoins({
        title: to ? 'Put coins in the stash' : 'Give coins',
        available: this.character().currency,
        targets,
        action: to ? 'Put in' : 'Give',
      })
      .subscribe((choice) => {
        if (!choice) return;
        const coins = { from: this.character().id, to: choice.to, currency: choice.currency };
        this.group.moveCoins(coins).subscribe(() => this.changed.emit());
      });
  }

  protected takeCoins(): void {
    const stash = this.group.inventory();
    if (!stash) return;
    this.dialogs
      .moveCoins({
        title: 'Take coins from the stash',
        available: stash.currency,
        targets: [{ value: this.character().id, label: this.character().name }],
        action: 'Take',
      })
      .subscribe((choice) => {
        if (!choice) return;
        this.group
          .moveCoins({ from: 'stash', to: choice.to, currency: choice.currency })
          .subscribe(() => this.changed.emit());
      });
  }

  protected split(): void {
    const stash = this.group.inventory();
    if (!stash) return;
    this.dialogs
      .split({ currency: stash.currency, characters: stash.characters })
      .subscribe((shares) => shares && this.group.split(shares).subscribe(() => this.changed.emit()));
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
        message: 'It goes for good. To give it to someone, use Take instead.',
        confirm: 'Take it out',
        danger: true,
      })
      .subscribe((yes) => yes && this.group.removeFromStash(item.id).subscribe());
  }

  /** a DM's: a stash item's flag, or the character's item's (its own route) */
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
