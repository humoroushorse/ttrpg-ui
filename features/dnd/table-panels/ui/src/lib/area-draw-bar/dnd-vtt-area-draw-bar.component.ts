import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Cell, VttCellsPen } from '@ttrpg-ui/shared/vtt/models';

const PENS: readonly { shape: VttCellsPen['shape']; label: string; icon: string }[] = [
  { shape: 'brush', label: 'Brush: click or drag over cells', icon: 'brush' },
  { shape: 'circle', label: 'Circle', icon: 'radio_button_unchecked' },
  { shape: 'cone', label: 'Cone', icon: 'change_history' },
  { shape: 'square', label: 'Square', icon: 'crop_square' },
  { shape: 'line', label: 'Line', icon: 'horizontal_rule' },
];
const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/**
 * While an area is drawn: the brush or a shape (circle, cone, square, line: dragged out as the measure of that kind,
 * marking or unmarking what it covers), the cell count, Done and Cancel, and the keyboard's way to draw, a cell
 * cursor (arrows move it; Space marks or unmarks, or with a shape starts it and puts it down; Shift with arrows marks
 * as it goes; Enter is Done, or puts a shape down; Esc drops a shape, or cancels). The page keeps the cells and the cursor; this says what the keys asked for.
 */
@Component({
  selector: 'lib-dnd-vtt-area-draw-bar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './dnd-vtt-area-draw-bar.component.html',
  styleUrl: './dnd-vtt-area-draw-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttAreaDrawBarComponent {
  readonly name = input.required<string>();
  readonly count = input(0);
  /** "row 4, column 7, marked" */
  readonly cursorLabel = input('');
  readonly busy = input(false);
  /** the brush, or a shape that marks or unmarks what it covers */
  readonly pen = input<VttCellsPen>({ shape: 'brush', mark: true });
  readonly penChange = output<Partial<VttCellsPen>>();
  protected readonly pens = PENS;
  /** the cursor moves by `step`; mark: Shift held, so the cell it lands on is marked */
  readonly cursorMove = output<{ step: Cell; mark: boolean }>();
  /** Space: the cell under the cursor marked, or unmarked */
  readonly cursorToggle = output<void>();
  readonly done = output<void>();
  readonly drawingCancel = output<void>();

  private readonly keys = viewChild.required<ElementRef<HTMLElement>>('keys');

  constructor() {
    // drawing starts with the keys at hand
    afterNextRender(() => this.keys().nativeElement.focus());
  }

  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.cursorMove.emit({ step, mark: event.shiftKey });
    else if (event.key === ' ') this.cursorToggle.emit();
    else if (event.key === 'Enter') this.done.emit();
    else if (event.key === 'Escape') this.drawingCancel.emit();
    else return;
    event.preventDefault();
    // Space would also start panning, and Esc clear the selection
    event.stopPropagation();
  }
}
