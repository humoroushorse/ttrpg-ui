import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { applyWhen, form, FormField, FormRoot, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable } from 'rxjs';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Entered = DndCampaignModels.Log.SheetRollEntered;

/** A sheet roll made with real dice: what to ask for, and how to send what was told */
export interface DndRollTotalAsked {
  /** what it's for: "Stealth check", "Longsword damage", "Initiative" */
  title: string;
  /** it has a d20 that can come up 20 or 1 (not damage) */
  d20: boolean;
  /** a save: it may be told as passed or failed instead of a total */
  save: boolean;
  /** sends what was told, or null for the app to roll it; the dialog closes once it's through */
  send: (entered: Entered | null) => Observable<unknown>;
}

/** what a sheet roll's title needs (the sheet's and the table's requests both have it) */
export interface TitledRoll {
  kind: DndCampaignModels.Log.SheetRollKind;
  ability?: DndCampaignModels.Log.RollAbility;
  skill?: string;
}

/** what the real-dice prompt calls a sheet roll before the server builds it: "Dexterity save", "Stealth check" */
export function sheetRollTitle(request: TitledRoll, attackName?: string): string {
  const ability = DndCharacterModels.Sheet.ABILITIES.find((a) => a.code === request.ability)?.name ?? 'Ability';
  switch (request.kind) {
    case 'attack':
      return attackName ? `${attackName} attack` : 'Attack';
    case 'damage':
      return attackName ? `${attackName} damage` : 'Damage';
    case 'save':
      return `${ability} save`;
    case 'check':
      return `${ability} check`;
    case 'skill':
      return `${DndCharacterModels.Sheet.SKILLS.find((s) => s.code === request.skill)?.name ?? 'Skill'} check`;
    case 'initiative':
      return 'Initiative';
  }
}

interface TotalModel {
  told: 'total' | 'passed' | 'failed';
  total: number | null;
  natural20: boolean;
  natural1: boolean;
}

/** an HTTP error's message, or the table's command error's ({status, message}) */
function messageOf(error: unknown): string {
  if (!(error instanceof HttpErrorResponse) && typeof (error as { message?: unknown } | null)?.message === 'string') {
    return (error as { message: string }).message;
  }
  return getErrorMessage(error);
}

/** the server's 422 names the field ("entered.total: 6 to 29 for 1d20 + 5"); the field's error says only the rest */
function fieldMessage(error: unknown): string {
  return messageOf(error).replace(/^entered(\.[a-z]+)?: /, '');
}

/**
 * A roll from the sheet with real dice (the campaign's dice setting, or with no campaign the character's own): the
 * total rolled at the table, a natural 20 or 1, or for a save only whether it passed; or Roll for me. The server
 * checks the total against what the roll can come to, and its message shows under the field until it's changed.
 */
@Component({
  selector: 'lib-dnd-sheet-roll-total',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-sheet-roll-total.component.html',
  styleUrl: './dnd-sheet-roll-total.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollTotalComponent {
  protected readonly data = inject<DndRollTotalAsked>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndSheetRollTotalComponent, boolean>>(MatDialogRef);
  protected readonly busy = signal(false);
  /** what the server said about the last total sent, until the field changes */
  protected readonly refused = signal<string | null>(null);
  /** why an outcome or Roll for me didn't go through */
  protected readonly failed = signal<string | null>(null);
  protected readonly model = signal<TotalModel>({ told: 'total', total: null, natural20: false, natural1: false });
  protected readonly totalForm = form(
    this.model,
    (entry) => {
      applyWhen(
        entry,
        ({ valueOf }) => valueOf(entry.told) === 'total',
        (asTotal) => {
          required(asTotal.total);
          SharedFormRules.wholeNumber(asTotal.total, { min: -100, max: 1000 });
          validate(asTotal.total, () => (this.refused() ? { kind: 'refused' } : undefined));
        },
      );
      validate(entry.natural1, ({ value, valueOf }) =>
        value() && valueOf(entry.natural20) ? { kind: 'both' } : undefined,
      );
    },
    { submission: { action: async () => this.send(this.entered()), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  private entered(): Entered {
    const { told, total, natural20, natural1 } = this.model();
    if (told !== 'total') return { outcome: told };
    const natural = natural20 ? 20 : natural1 ? 1 : undefined;
    return { total: total ?? 0, ...(natural ? { natural } : {}) };
  }

  protected totalChanged(): void {
    this.refused.set(null);
  }

  protected rollForMe(): void {
    this.send(null);
  }

  private send(entered: Entered | null): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(null);
    this.data.send(entered).subscribe({
      next: () => {
        this.busy.set(false);
        this.dialogRef.close(true);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        if (entered && 'total' in entered) {
          this.refused.set(fieldMessage(error));
          this.totalForm.total().markAsTouched();
        } else {
          this.failed.set(messageOf(error));
        }
      },
    });
  }
}
