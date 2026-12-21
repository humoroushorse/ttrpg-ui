import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';

/** Where an item or coins can go: the stash, or a character */
export interface DndInventoryTarget {
  value: string;
  label: string;
}

export interface DndMoveItemData {
  /** "Give Potion of Healing", "Take Rope from the stash" */
  title: string;
  itemName: string;
  /** how many there are */
  quantity: number;
  /** an item with charges moves whole */
  whole: boolean;
  targets: DndInventoryTarget[];
  /** the one picked to begin with; the first when absent */
  to?: string;
  /** the button's word: Give, Take, Put in */
  action: string;
}

export interface DndMoveItemChoice {
  to: string;
  quantity: number;
}

/** How many of an item go, and where (one target: no choice) */
@Component({
  selector: 'lib-dnd-move-item-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './move-item-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndMoveItemDialogComponent {
  protected readonly data = inject<DndMoveItemData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndMoveItemDialogComponent, DndMoveItemChoice>>(MatDialogRef);
  protected readonly model = signal<{ to: string; quantity: number | null }>({
    to: this.data.to ?? this.data.targets[0]?.value ?? '',
    quantity: this.data.quantity,
  });
  protected readonly moveForm = form(
    this.model,
    (move) => {
      required(move.to);
      SharedFormRules.wholeNumber(move.quantity, { min: 1, max: this.data.quantity });
    },
    { submission: { action: async () => this.done(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  private done(): void {
    const { to, quantity } = this.model();
    this.dialogRef.close({ to, quantity: quantity ?? this.data.quantity });
  }
}
