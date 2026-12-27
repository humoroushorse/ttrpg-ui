import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { form, FormField, FormRoot, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetDeathSavesComponent } from '../death-saves/dnd-sheet-death-saves.component';

/**
 * A character's hit points on its sheet, for whoever may change them: current of maximum and temporary hit points,
 * an amount to deal as damage (Enter or Damage; a critical hit's while it's down) or heal, death saves while it's
 * down, the concentration save damage called for, and Undo when there's a change to put back. The state comes in;
 * each change goes out as a health.update's fields, a save to roll, or Revive.
 */
@Component({
  selector: 'lib-dnd-sheet-health',
  imports: [
    DndSheetDeathSavesComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-sheet-health.component.html',
  styleUrl: './dnd-sheet-health.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetHealthComponent {
  readonly health = input.required<DndVttModels.Vtt.VttTokenHealthSchema>();
  /** the sheet's maximum, for a state that leaves it out */
  readonly maxHp = input<number | null>(null);
  readonly busy = input(false);
  /** Undo shows only when there's something to put back */
  readonly canUndo = input(false);
  readonly canRevive = input(false);
  readonly healthChange = output<DndVttModels.Vtt.DndHealthChange>();
  readonly undo = output<void>();
  readonly rollSave = output<'death' | 'concentration'>();
  readonly revive = output<void>();

  /** the next damage is a critical hit's (two death save failures), offered while it's down */
  protected readonly critical = signal(false);
  protected readonly current = computed(() => this.health().hp_current ?? null);
  protected readonly max = computed(() => this.health().hp_max ?? this.maxHp());
  /** while down: the server's counts, or none yet */
  protected readonly deathSaves = computed(() => {
    const health = this.health();
    if (health.death_saves) return health.death_saves;
    return health.hp_current === 0 ? { successes: 0, failures: 0 } : null;
  });
  protected readonly down = computed(() => this.health().hp_current === 0);

  /** the amount to deal or heal */
  protected readonly hit = signal<{ amount: number | null }>({ amount: null });
  protected readonly hitForm = form(
    this.hit,
    (hit) => {
      required(hit.amount);
      SharedFormRules.wholeNumber(hit.amount, { min: 1 });
    },
    { submission: { action: async () => this.applyHit('damage'), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** what the server last said, until changed here */
  protected readonly temporary = linkedSignal<{ hpTemp: number | null }>(() => ({
    hpTemp: this.health().hp_temp ?? 0,
  }));
  protected readonly temporaryForm = form(this.temporary, (temporary) => {
    required(temporary.hpTemp);
    SharedFormRules.wholeNumber(temporary.hpTemp, { min: 0 });
  });

  protected onHeal(): void {
    void submit(this.hitForm, {
      action: async () => this.applyHit('heal'),
      onInvalid: SharedFormSubmit.focusFirstInvalid,
    });
  }

  /** sent once the field is left or Enter is pressed, and only when it's valid */
  protected onTemporary(): void {
    const field = this.temporaryForm.hpTemp();
    field.markAsTouched();
    if (!field.valid() || this.busy()) return;
    const value = field.value() ?? 0;
    if (value !== (this.health().hp_temp ?? 0)) this.healthChange.emit({ hp_temp: value });
  }

  private applyHit(kind: 'damage' | 'heal'): void {
    const amount = this.hit().amount;
    if (this.busy() || amount === null) return;
    const critical = kind === 'damage' && this.down() && this.critical();
    this.healthChange.emit(
      kind === 'damage' ? { damage: amount, ...(critical ? { critical } : {}) } : { heal: amount },
    );
    this.critical.set(false);
    this.hit.set({ amount: null });
    this.hitForm().reset();
  }
}
