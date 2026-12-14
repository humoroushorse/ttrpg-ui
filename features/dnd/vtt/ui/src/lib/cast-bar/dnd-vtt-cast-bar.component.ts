import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { form, FormField, max, min, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Cell } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** What the cast bar shows of the cast in hand */
export interface DndVttCastView {
  spellName: string;
  options: readonly DndVttModels.Casts.DndCastOption[];
  option: number;
  sizeFeet: number;
  /** the spell's range for its size: the smallest and largest, in grid steps */
  minFeet: number;
  maxFeet: number;
  stepFeet: number;
  resizable: boolean;
  /** null: no caster */
  casterName: string | null;
  /** what to select to cast from a token: "a token", or a player's "one of your tokens" */
  casterHint: string;
  /** the ghost's size, where it is, and why it isn't allowed, if it isn't */
  label: string;
  warning: boolean;
  /** a cast placed before, being changed */
  editing: boolean;
}

/**
 * While a spell's area is on the cursor: which of its shapes, its size (the wheel, [ and ], or the field), who casts
 * it, why it's red, "Only what the rules allow", and the keyboard's way to place it, a cell cursor (arrows move it;
 * , and . turn a line, cone or wall; [ and ] resize; Space or Enter puts it down; Esc cancels).
 * The page keeps the cast; this says what was asked for.
 */
@Component({
  selector: 'lib-dnd-vtt-cast-bar',
  imports: [
    FormField,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatSlideToggleModule,
  ],
  templateUrl: './dnd-vtt-cast-bar.component.html',
  styleUrl: './dnd-vtt-cast-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttCastBarComponent {
  readonly cast = input.required<DndVttCastView>();
  readonly legalOnly = input(false);
  /** "row 4, column 7" */
  readonly cursorLabel = input('');
  readonly busy = input(false);
  readonly optionChange = output<number>();
  readonly sizeChange = output<number>();
  /** one grid step bigger (1) or smaller (-1) */
  readonly sizeStep = output<number>();
  /** a line, cone or wall turned 15°: clockwise (1) or back (-1) */
  readonly angleStep = output<number>();
  readonly legalOnlyChange = output<boolean>();
  readonly cursorMove = output<Cell>();
  /** Space or Enter: put the cast down at the cursor */
  readonly cursorPlace = output<'space' | 'enter'>();
  readonly castCancel = output<void>();
  /** a cast being changed: taken off the map */
  readonly removeCast = output<void>();
  private readonly keys = viewChild.required<ElementRef<HTMLElement>>('keys');
  private readonly size = linkedSignal(() => ({ feet: this.cast().sizeFeet as number | null }));
  protected readonly sizeForm = form(this.size, (size) => {
    required(size.feet);
    min(size.feet, 1);
    max(size.feet, 10000);
  });

  constructor() {
    // the keys at hand as soon as there's something to place
    afterNextRender(() => this.keys().nativeElement.focus());
  }

  protected onSize(): void {
    const field = this.sizeForm.feet();
    field.markAsTouched();
    const feet = this.size().feet;
    if (field.valid() && feet !== null && feet !== this.cast().sizeFeet) this.sizeChange.emit(feet);
  }

  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.cursorMove.emit(step);
    else if (event.key === ' ') this.cursorPlace.emit('space');
    else if (event.key === 'Enter') this.cursorPlace.emit('enter');
    else if (event.key === '[') this.sizeStep.emit(-1);
    else if (event.key === ']') this.sizeStep.emit(1);
    else if (event.key === ',') this.angleStep.emit(-1);
    else if (event.key === '.') this.angleStep.emit(1);
    else if (event.key === 'Escape') this.castCancel.emit();
    else return;
    event.preventDefault();
    // Space would also start panning, and Esc clear the selection
    event.stopPropagation();
  }
}
