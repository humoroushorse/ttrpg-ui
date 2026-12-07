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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable, of } from 'rxjs';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';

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
 * remove; edit the coins. Items from a starting equipment pick say so; changing that pick takes back the untouched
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
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    UpperCasePipe,
  ],
  templateUrl: './inventory.component.html',
  styleUrl: './inventory.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndInventoryComponent {
  private readonly api = inject(DndCharacterApiService);

  readonly character = input.required<Character>();

  readonly changed = output<void>();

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

  private run(write: (character: Character) => Observable<Character>): void {
    this.saving.set(true);
    this.error.set(null);
    write(this.character()).subscribe({
      next: () => {
        this.saving.set(false);
        this.changed.emit();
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
