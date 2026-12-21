import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { applyEach, form, FormField, FormRoot, required } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, of } from 'rxjs';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import {
  DndRarityFilter,
  DndRarityFilterComponent,
  DndRarityMarkComponent,
  rarityShown,
} from '@ttrpg-ui/features/dnd/characters/ui';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Item = DndCharacterModels.Characters.CharacterItem;
type CatalogItem = DndCharacterModels.Characters.CatalogItemRef;
type Coin = DndCharacterModels.Characters.Coin;
type Currency = DndCharacterModels.Characters.Currency;

const COINS: Coin[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

interface QuantityRow {
  id: string;
  quantity: number | null;
}

/**
 * The character's items and coins: add from the catalog or by name, change the quantity, equip,
 * attune, spend and get back charges (read from the item's text), remove; edit the coins. Each catalog item shows
 * its rarity, category and attunement as tags. Items from a starting equipment pick say so; changing that pick takes back the untouched
 * ones. A DM's gift says so, and that campaign's DMs can take it back while nobody has changed it.
 * Only the owner and editors change the rest (`viewer.can_edit`). Each write sends the version shown
 * (If-Match); `changed` asks the page to reload.
 */
@Component({
  selector: 'lib-dnd-inventory',
  imports: [
    FormField,
    FormRoot,
    MatAutocompleteModule,
    MatButtonModule,
    MatCheckboxModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    DndRarityFilterComponent,
    DndRarityMarkComponent,
    UpperCasePipe,
  ],
  templateUrl: './inventory.component.html',
  styleUrl: './inventory.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndInventoryComponent {
  private readonly api = inject(DndCharacterApiService);
  private readonly notifications = inject(SharedNotificationService);

  readonly character = input.required<Character>();

  readonly changed = output<void>();

  /** in a campaign: Give and To the group, which the parent asks about and sends */
  readonly inCampaign = input(false);
  readonly give = output<Item>();
  readonly toGroup = output<Item>();
  readonly putCoins = output<void>();
  readonly giveCoins = output<void>();
  /** one line per item: no tags or where it came from */
  readonly compact = input(false);

  protected readonly rarity = signal<DndRarityFilter>([]);

  /** its campaign's DMs pin items, mark quest items and hide who holds them */
  protected readonly dm = computed(() => !!this.character().viewer?.can_give);

  protected readonly flagButtons: {
    key: 'pinned' | 'quest' | 'holder_hidden';
    label: string;
    iconOn: string;
    iconOff: string;
  }[] = [
    { key: 'pinned', label: 'Pinned to the character', iconOn: 'lock', iconOff: 'lock_open' },
    { key: 'quest', label: 'Quest item', iconOn: 'flag', iconOff: 'outlined_flag' },
    { key: 'holder_hidden', label: 'Hide who holds it', iconOn: 'visibility_off', iconOff: 'visibility' },
  ];

  protected readonly saving = signal(false);

  protected readonly error = signal<string | null>(null);

  protected readonly search = signal('');

  /** The owner and editors (an API without `viewer` predates sharing: the caller owns it) */
  protected readonly canEdit = computed(() => this.character().viewer?.can_edit ?? true);

  /** The caller is a DM of the campaign the character is in now */
  private readonly campaignDM = computed(() => !!this.character().viewer?.can_give);

  protected readonly coins = computed(() =>
    COINS.map((coin) => ({ coin, amount: this.character().currency[coin] ?? 0 })).filter((entry) => entry.amount),
  );

  protected readonly allCoins = COINS;

  protected readonly editingCoins = signal(false);

  /** The coins being edited, every kind (an empty field is null) */
  protected readonly coinDraft = signal<Record<Coin, number | null>>(emptyCoins());
  protected readonly coinForm = form(
    this.coinDraft,
    (coins) => {
      for (const coin of COINS) {
        required(coins[coin]);
        SharedFormRules.wholeNumber(coins[coin], { min: 0 });
      }
    },
    { submission: { action: async () => this.saveCoins(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  /** The quantities being edited in the item table, following the character's items */
  protected readonly quantities = linkedSignal<QuantityRow[]>(() =>
    this.character().items.map((item) => ({ id: item.id, quantity: item.quantity })),
  );
  protected readonly quantityForm = form(this.quantities, (quantities) => {
    applyEach(quantities, (row) => {
      required(row.quantity);
      SharedFormRules.wholeNumber(row.quantity, { min: 0 });
    });
  });

  /** The starting equipment picks, which grant items */
  private readonly equipmentPicks = computed(
    () =>
      new Set(
        this.character()
          .choices.filter((choice) => choice.slot.includes(':equipment'))
          .map((choice) => choice.id),
      ),
  );

  protected readonly matches = rxResource<CatalogItem[], string>({
    params: () => this.search().trim(),
    stream: ({ params }) => (params.length >= 2 ? this.api.searchItems(params) : of([])),
  });

  protected name(item: Item): string {
    return item.custom_name ?? item.item_name ?? '?';
  }

  protected fromStartingEquipment(item: Item): boolean {
    return !!item.granted_by_id && this.equipmentPicks().has(item.granted_by_id);
  }

  /** A DM of the giving campaign, while the character is still in it (the API also wants it unchanged) */
  protected canTakeBack(item: Item): boolean {
    return this.campaignDM() && !!item.given_by && item.given_campaign_id === this.character().campaign_id;
  }

  protected optionLabel(item: CatalogItem): string {
    return `${item.name} (${item.source_slug.replaceAll('_', ' ')}, ${item.dnd_version_year})`;
  }

  protected onAddCatalog(item: CatalogItem): void {
    this.search.set('');
    this.run((character) => this.api.addItem(character.id, { item_id: item.id }, character.version));
  }

  /** Not in the catalog: a custom item of that name */
  protected onAddCustom(): void {
    const name = this.search().trim();
    if (!name) return;
    this.search.set('');
    this.run((character) => this.api.addItem(character.id, { custom_name: name }, character.version));
  }

  protected onQuantity(item: Item, index: number): void {
    const row = this.quantities()[index];
    const field = this.quantityForm[index].quantity();
    field.markAsTouched();
    if (row?.id !== item.id || !field.valid()) return;
    const quantity = row.quantity;
    if (quantity === null || quantity === item.quantity) return;
    this.run((character) => this.api.updateItem(character.id, item.id, { quantity }, character.version));
  }

  protected onEquipped(item: Item, equipped: boolean): void {
    this.run((character) => this.api.updateItem(character.id, item.id, { equipped }, character.version));
  }

  protected onAttuned(item: Item, attuned: boolean): void {
    this.run((character) => this.api.updateItem(character.id, item.id, { attuned }, character.version));
  }

  protected onCharges(item: Item, used: number): void {
    if (used < 0 || used > (item.charges_max ?? 0)) return;
    this.run((character) => this.api.updateItem(character.id, item.id, { charges_used: used }, character.version));
  }

  /** "Starting equipment · From the DM": where it came from, under its name */
  protected origin(item: Item): string {
    return [this.fromStartingEquipment(item) ? 'Starting equipment' : '', item.given_by ? 'From the DM' : '']
      .filter(Boolean)
      .join(' · ');
  }

  /** whether its ⋮ menu has anything for the caller */
  protected hasMenu(item: Item): boolean {
    return this.dm() || this.canTakeBack(item) || (this.canEdit() && (!item.pinned || !!item.used_up));
  }
  /** "Regains 1d6 + 1 at dawn", and a recharge waiting at the table */
  protected rechargeLine(item: Item): string {
    const recharge = item.recharge;
    if (!recharge) return '';
    const line = `Regains ${recharge.all ? 'all' : recharge.dice} at ${recharge.at}`;
    return item.recharge_pending ? `${line}. Recharge to roll at the table` : line;
  }

  /** "Wand", "Requires attunement" until attuned, "Pinned by the DM", "Quest item" (the rarity has its own mark) */
  protected tags(item: Item): string[] {
    return [
      item.subcategory || item.category ? titleWords(item.subcategory || item.category || '') : '',
      item.requires_attunement && !item.attuned ? 'Requires attunement' : '',
      item.pinned ? 'Pinned by the DM' : '',
      item.quest ? 'Quest item' : '',
    ].filter(Boolean);
  }

  protected shown(item: Item): boolean {
    return rarityShown(this.rarity(), item.rarity);
  }

  protected onFlag(item: Item, flag: 'pinned' | 'quest' | 'holder_hidden', on: boolean): void {
    this.run((character) => this.api.updateItem(character.id, item.id, { [flag]: on }, character.version));
  }

  /** a potion or scroll used, away from the table: one fewer (the last one goes, unless pinned), with Undo */
  protected onUseOne(item: Item): void {
    const last = item.quantity <= 1;
    const name = this.name(item);
    this.run(
      (character) =>
        last && !item.pinned
          ? this.api.deleteItem(character.id, item.id, character.version)
          : this.api.updateItem(character.id, item.id, { quantity: item.quantity - 1 }, character.version),
      () =>
        this.notifications
          .open({
            message: last ? `Used your last ${name}` : `Used ${name}: ${item.quantity - 1} left`,
            actions: [{ label: 'Undo' }],
          })
          .subscribe((action) => action === 'Undo' && this.undoUse(item, last && !item.pinned)),
    );
  }
  /** the item as it was: back with its own id, or one more */
  private undoUse(item: Item, gone: boolean): void {
    this.run((character) =>
      gone
        ? this.api.addItem(
            character.id,
            {
              id: item.id,
              ...(item.item_id ? { item_id: item.item_id } : {}),
              ...(item.custom_name ? { custom_name: item.custom_name } : {}),
              ...(item.custom_description ? { custom_description: item.custom_description } : {}),
              ...(item.note ? { note: item.note } : {}),
              quantity: item.quantity,
              equipped: item.equipped,
              attuned: item.attuned,
            },
            character.version,
          )
        : this.api.updateItem(character.id, item.id, { quantity: item.quantity }, character.version),
    );
  }
  protected onRemove(item: Item): void {
    this.run((character) => this.api.deleteItem(character.id, item.id, character.version));
  }

  protected onEditCoins(): void {
    const currency = this.character().currency;
    this.coinDraft.set(Object.fromEntries(COINS.map((coin) => [coin, currency[coin] ?? 0])) as Record<Coin, number>);
    this.coinForm().reset();
    this.editingCoins.set(true);
  }

  private saveCoins(): void {
    if (this.saving()) return;
    this.editingCoins.set(false);
    const draft = this.coinDraft();
    const currency = Object.fromEntries(COINS.map((coin) => [coin, draft[coin] ?? 0])) as Currency;
    this.run((character) => this.api.patch(character.id, { currency }, character.version));
  }

  private run(write: (character: Character) => Observable<Character>, then?: () => void): void {
    this.saving.set(true);
    this.error.set(null);
    write(this.character()).subscribe({
      next: () => {
        this.saving.set(false);
        this.changed.emit();
        then?.();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(getErrorMessage(error));
        this.changed.emit();
      },
    });
  }
}

function emptyCoins(): Record<Coin, number | null> {
  return { pp: null, gp: null, ep: null, sp: null, cp: null };
}
