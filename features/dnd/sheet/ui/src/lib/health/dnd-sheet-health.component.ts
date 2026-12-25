import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { form, FormField, FormRoot, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type SaveKind = 'successes' | 'failures';

const SAVE_NOUNS: Record<SaveKind, string> = { successes: 'success', failures: 'failure' };

/**
 * A character's hit points on its sheet, for whoever may change them: current of maximum and temporary hit points,
 * an amount to deal as damage (Enter or Damage) or heal, death saves while it's down, and Undo when there's a change
 * to put back. The state comes in; each change goes out as a health.update's fields.
 */
@Component({
  selector: 'lib-dnd-sheet-health',
  imports: [FormField, FormRoot, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatTooltipModule],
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
  readonly healthChange = output<DndVttModels.Vtt.DndHealthChange>();
  readonly undo = output<void>();

  protected readonly saveKinds: readonly SaveKind[] = ['successes', 'failures'];
  protected readonly pips = [1, 2, 3];
  protected readonly current = computed(() => this.health().hp_current ?? null);
  protected readonly max = computed(() => this.health().hp_max ?? this.maxHp());
  /** while down: the server's counts, or none yet */
  protected readonly deathSaves = computed(() => {
    const health = this.health();
    if (health.death_saves) return health.death_saves;
    return health.hp_current === 0 ? { successes: 0, failures: 0 } : null;
  });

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

  /** a pip clicked: up to it, or one fewer when it's the last one set */
  protected onDeathSave(kind: SaveKind, pip: number): void {
    const now = this.deathSaves()?.[kind] ?? 0;
    const next = now === pip ? pip - 1 : pip;
    this.healthChange.emit(kind === 'successes' ? { death_successes: next } : { death_failures: next });
  }

  /** "Death save success 2 of 3" */
  protected pipLabel(kind: SaveKind, pip: number): string {
    return `Death save ${SAVE_NOUNS[kind]} ${pip} of 3`;
  }

  private applyHit(kind: 'damage' | 'heal'): void {
    const amount = this.hit().amount;
    if (this.busy() || amount === null) return;
    this.healthChange.emit(kind === 'damage' ? { damage: amount } : { heal: amount });
    this.hit.set({ amount: null });
    this.hitForm().reset();
  }
}
