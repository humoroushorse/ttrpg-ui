import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { applyWhen, form, FormField, FormRoot, pattern, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { SharedFormsSingleSelectComponent } from '@ttrpg-ui/shared/forms/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Coin = DndCharacterModels.Characters.Coin;

const COINS: Coin[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

interface Gift {
  itemName: string;
  itemDescription: string;
  itemQuantity: number | null;
  /** added to what the character has; empty or 0: none */
  coins: Record<Coin, number | null>;
  boonName: string;
  /** one of MODIFIER_TARGETS */
  boonTarget: string | null;
  /** added to the target; below 0 takes off */
  boonAmount: number | null;
}

const EMPTY_GIFT: Gift = {
  itemName: '',
  itemDescription: '',
  itemQuantity: 1,
  coins: { pp: null, gp: null, ep: null, sp: null, cp: null },
  boonName: '',
  boonTarget: null,
  boonAmount: 1,
};

const givesItem = (gift: Gift): boolean => gift.itemName.trim() !== '';

const givesCoins = (gift: Gift): boolean => COINS.some((coin) => !!gift.coins[coin]);

/** a boon or bane counts as given once its name or what it adds to is filled in */
const givesBoon = (gift: Gift): boolean => gift.boonName.trim() !== '' || gift.boonTarget !== null;

/** The gift as the API takes it, from a valid form */
function giftBody(gift: Gift): DndCampaignModels.Campaigns.CampaignGift {
  const body: DndCampaignModels.Campaigns.CampaignGift = {};
  const name = gift.itemName.trim();
  if (name && gift.itemQuantity !== null) {
    body.items = [
      { custom_name: name, custom_description: gift.itemDescription.trim() || undefined, quantity: gift.itemQuantity },
    ];
  }
  const currency: Partial<Record<Coin, number>> = {};
  for (const coin of COINS) {
    const amount = gift.coins[coin];
    if (amount) currency[coin] = amount;
  }
  if (Object.keys(currency).length) body.currency = currency;
  const label = gift.boonName.trim();
  if (label && gift.boonTarget !== null && gift.boonAmount !== null) {
    body.modifiers = [{ label, target: gift.boonTarget, op: 'add', value: gift.boonAmount }];
  }
  return body;
}

/**
 * A DM gives one character in the campaign a custom item, coins (added to what it has) and a boon or
 * bane that adds to a number (+1 AC, −2 Strength), in one gift. A custom item's name and description
 * stay the DMs'; the boon counts only while the character is in the campaign.
 */
@Component({
  selector: 'lib-dnd-campaign-gift',
  imports: [
    UpperCasePipe,
    FormField,
    FormRoot,
    // only for the shared select, which can't bind a Signal Forms field
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    SharedFormsSingleSelectComponent,
  ],
  templateUrl: './campaign-gift.component.html',
  styleUrl: './campaign-gift.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignGiftComponent {
  private readonly api = inject(DndCampaignApiService);

  readonly campaignId = input.required<string>();

  readonly character = input.required<DndCampaignModels.Campaigns.CampaignCharacter>();

  readonly given = output<void>();

  readonly closed = output<void>();

  protected readonly coins = COINS;

  protected readonly targets = DndCharacterModels.Sheet.MODIFIER_TARGETS;

  protected readonly gift = signal<Gift>(EMPTY_GIFT);

  protected readonly giftForm = form(
    this.gift,
    (gift) => {
      validate(gift, ({ value }) => {
        const v = value();
        return givesItem(v) || givesCoins(v) || givesBoon(v) ? undefined : { kind: 'empty' };
      });
      applyWhen(
        gift.itemQuantity,
        ({ valueOf }) => givesItem(valueOf(gift)),
        (quantity) => {
          required(quantity);
          SharedFormRules.wholeNumber(quantity, { min: 1 });
        },
      );
      for (const coin of COINS) SharedFormRules.wholeNumber(gift.coins[coin], { min: 0 });
      required(gift.boonName, { when: ({ valueOf }) => valueOf(gift.boonTarget) !== null });
      // blank counts as missing
      pattern(gift.boonName, /\S/, { when: ({ valueOf }) => valueOf(gift.boonTarget) !== null });
      required(gift.boonTarget, { when: ({ valueOf }) => valueOf(gift.boonName).trim() !== '' });
      applyWhen(
        gift.boonAmount,
        ({ valueOf }) => givesBoon(valueOf(gift)),
        (amount) => {
          required(amount);
          SharedFormRules.wholeNumber(amount);
          validate(amount, ({ value }) => (value() === 0 ? { kind: 'zero' } : undefined));
        },
      );
    },
    { submission: { action: async () => this.give(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly saving = signal(false);

  protected readonly error = signal<string | null>(null);

  /** the shared select can't bind the field, so it's set from the select's change */
  protected onBoonTarget(target: string | null): void {
    const field = this.giftForm.boonTarget();
    field.value.set(target);
    field.markAsTouched();
  }

  private give(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.give(this.campaignId(), this.character().id, giftBody(this.gift())).subscribe({
      next: () => {
        this.saving.set(false);
        this.gift.set(EMPTY_GIFT);
        this.giftForm().reset();
        this.given.emit();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(getErrorMessage(error));
      },
    });
  }
}
