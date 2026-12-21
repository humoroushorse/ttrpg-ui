import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { applyEach, form, FormField, FormRoot, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
/** One roll asked for: a combatant's initiative, an item's recharge */
export interface DndRollAsked {
  id: string;
  /** "Mira's initiative" */
  label: string;
  /** "1d20 + 3": what to roll */
  dice: string;
  /** dice to enter: 1, or 2 for a d20 with advantage or disadvantage */
  count: number;
  /** each die's faces, when they aren't the dialog's (a recharge's 2d4 + 1d6) */
  sides?: number[];
}
/** What was rolled for each, by id; rolled null: the app rolls it */
export type DndRollAnswer = { id: string; rolled: number[] | null }[];
interface PromptData {
  title: string;
  asked: DndRollAsked[];
  /** each die's faces, for the field's limits */
  sides: number;
}
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
interface Row {
  id: string;
  values: { roll: number | null; sides: number }[];
}
/**
 * The campaign's players roll their own dice (play.dice): what they rolled at the table, a field a die. Roll for me
 * on a row, or the dialog's, leaves it to the app.
 */
@Component({
  selector: 'lib-dnd-vtt-roll-prompt',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-vtt-roll-prompt.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttRollPromptComponent {
  protected readonly data = inject<PromptData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<DndVttRollPromptComponent, DndRollAnswer>);
  /** rows the viewer left to the app */
  protected readonly byApp = signal<ReadonlySet<string>>(new Set());
  protected readonly rows = signal<Row[]>(
    this.data.asked.map((asked) => ({
      id: asked.id,
      values: Array.from({ length: asked.count }, (_, i) => ({
        roll: null,
        sides: asked.sides?.[i] ?? this.data.sides,
      })),
    })),
  );
  protected readonly rollForm = form(
    this.rows,
    (rows) => {
      applyEach(rows, (row) => {
        applyEach(row.values, (die) => {
          required(die.roll, { when: ({ valueOf }) => !this.byApp().has(valueOf(row.id)) });
          SharedFormRules.wholeNumber(die.roll, { min: 1 });
          validate(die.roll, ({ value, valueOf }) => {
            const roll = value();
            return roll !== null && roll > valueOf(die.sides) ? { kind: 'max' } : undefined;
          });
        });
      });
    },
    { submission: { action: async () => this.done(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** "d20"; with more dice, "First d6", "Second d6" */
  protected dieLabel(count: number, index: number, sides: number): string {
    if (count < 2) return `d${sides}`;
    return `${ORDINALS[index] ?? `Die ${index + 1}:`} d${sides}`;
  }
  protected rollForMe(id: string): void {
    this.byApp.update((ids) => new Set([...ids, id]));
    if (this.data.asked.length === 1) this.done();
  }
  protected allByApp(): void {
    this.dialogRef.close(this.data.asked.map((asked) => ({ id: asked.id, rolled: null })));
  }
  private done(): void {
    this.dialogRef.close(
      this.rows().map((row) => ({
        id: row.id,
        rolled: this.byApp().has(row.id) ? null : row.values.map((die) => die.roll ?? 0),
      })),
    );
  }
}
@Injectable({ providedIn: 'root' })
export class DndVttRollPromptService {
  private readonly dialog = inject(MatDialog);
  /** null: closed without an answer */
  open(title: string, asked: DndRollAsked[], sides = 20): MatDialogRef<DndVttRollPromptComponent, DndRollAnswer> {
    return this.dialog.open<DndVttRollPromptComponent, PromptData, DndRollAnswer>(DndVttRollPromptComponent, {
      data: { title, asked, sides },
      width: '28rem',
      maxWidth: '95vw',
    });
  }
}
