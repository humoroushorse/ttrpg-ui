import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { form, FormField, FormRoot, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { coinsLine } from './coins-line';

type Coin = DndCampaignModels.Inventory.Coin;
type Currency = DndCampaignModels.Inventory.Currency;
type Split = DndCampaignModels.Inventory.InventorySplit;

export interface DndSplitData {
  /** the stash's coins */
  currency: Currency;
  characters: { id: string; name: string }[];
}

interface SplitModel {
  amounts: Record<Coin, number | null>;
  people: { id: string; name: string; included: boolean }[];
}

/**
 * Sharing the stash's coins: all of it among everyone to begin with. Lower an amount, or untick someone to leave
 * them out; each share is even, and what doesn't share evenly stays in the stash (no coin is changed for another)
 */
@Component({
  selector: 'lib-dnd-split-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    SharedDialogHeaderComponent,
    UpperCasePipe,
  ],
  templateUrl: './split-dialog.component.html',
  styleUrl: './inventory-dialogs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSplitDialogComponent {
  protected readonly data = inject<DndSplitData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndSplitDialogComponent, Split>>(MatDialogRef);
  protected readonly coins = DndCampaignModels.Inventory.COINS.filter((coin) => (this.data.currency[coin] ?? 0) > 0);
  protected readonly model = signal<SplitModel>({
    amounts: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...this.data.currency },
    people: this.data.characters.map((c) => ({ ...c, included: true })),
  });
  protected readonly splitForm = form(
    this.model,
    (split) => {
      for (const coin of this.coins) {
        required(split.amounts[coin]);
        SharedFormRules.wholeNumber(split.amounts[coin], { min: 0, max: this.data.currency[coin] ?? 0 });
      }
      validate(split.people, ({ value }) =>
        value().some((p) => p.included) ? null : { kind: 'nobody', message: 'Tick at least one character' },
      );
    },
    { submission: { action: async () => this.done(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly count = computed(() => this.model().people.filter((p) => p.included).length);

  /** each one's share: even, rounded down */
  protected readonly share = computed<Currency>(() => {
    const n = this.count();
    const share: Currency = {};
    for (const coin of this.coins) {
      const each = n ? Math.floor((this.model().amounts[coin] ?? 0) / n) : 0;
      if (each > 0) share[coin] = each;
    }
    return share;
  });

  /** what stays in the stash */
  protected readonly left = computed<Currency>(() => {
    const left: Currency = {};
    for (const coin of this.coins) {
      const rest = (this.data.currency[coin] ?? 0) - (this.share()[coin] ?? 0) * this.count();
      if (rest > 0) left[coin] = rest;
    }
    return left;
  });

  protected readonly coinsLine = coinsLine;

  private done(): void {
    const share = this.share();
    if (!Object.keys(share).length) return;
    this.dialogRef.close({
      shares: this.model()
        .people.filter((p) => p.included)
        .map((p) => ({ character_id: p.id, currency: share })),
    });
  }
}
