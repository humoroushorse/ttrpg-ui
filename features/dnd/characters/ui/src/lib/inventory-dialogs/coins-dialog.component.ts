import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { form, FormField, FormRoot, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndInventoryTarget } from './move-item-dialog.component';

type Coin = DndCampaignModels.Inventory.Coin;
type Currency = DndCampaignModels.Inventory.Currency;

export interface DndCoinsData {
  /** "Put coins in the stash", "Give coins" */
  title: string;
  /** what there is to move, by coin */
  available: Currency;
  targets: DndInventoryTarget[];
  to?: string;
  action: string;
}

export interface DndCoinsChoice {
  to: string;
  currency: Currency;
}

interface CoinsModel {
  to: string;
  coins: Record<Coin, number | null>;
}

/** How many of each coin go, and where; up to what there is, more than none in all */
@Component({
  selector: 'lib-dnd-coins-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SharedDialogHeaderComponent,
    UpperCasePipe,
  ],
  templateUrl: './coins-dialog.component.html',
  styleUrl: './inventory-dialogs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCoinsDialogComponent {
  protected readonly data = inject<DndCoinsData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndCoinsDialogComponent, DndCoinsChoice>>(MatDialogRef);
  /** the coins there are, most valuable first */
  protected readonly coins = DndCampaignModels.Inventory.COINS.filter((coin) => (this.data.available[coin] ?? 0) > 0);
  protected readonly model = signal<CoinsModel>({
    to: this.data.to ?? this.data.targets[0]?.value ?? '',
    coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
  });
  protected readonly coinsForm = form(
    this.model,
    (move) => {
      required(move.to);
      for (const coin of this.coins) {
        required(move.coins[coin]);
        SharedFormRules.wholeNumber(move.coins[coin], { min: 0, max: this.data.available[coin] ?? 0 });
      }
      validate(move.coins, ({ value }) =>
        Object.values(value()).some((n) => (n ?? 0) > 0) ? null : { kind: 'none', message: 'Move at least one coin' },
      );
    },
    { submission: { action: async () => this.done(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  private done(): void {
    const { to, coins } = this.model();
    const currency: Currency = {};
    for (const coin of this.coins) if ((coins[coin] ?? 0) > 0) currency[coin] = coins[coin] ?? 0;
    this.dialogRef.close({ to, currency });
  }
}
