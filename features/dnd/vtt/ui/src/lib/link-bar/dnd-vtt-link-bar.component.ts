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
import { Cell } from '@ttrpg-ui/shared/vtt/models';

const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/**
 * While a scene link's tile is picked: what's placed, what to do, Cancel, and the keyboard's way, a cell cursor
 * (arrows move it, Enter or Space places the end there, Esc cancels). The page keeps the cursor; this says what the
 * keys asked for.
 */
@Component({
  selector: 'lib-dnd-vtt-link-bar',
  imports: [MatButtonModule],
  templateUrl: './dnd-vtt-link-bar.component.html',
  styleUrl: './dnd-vtt-link-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttLinkBarComponent {
  /** "Placing Downstairs" */
  readonly title = input.required<string>();
  /** what to do now: "Click a tile for this end", "Opening The Cellar…" */
  readonly hint = input('');
  /** "row 4, column 7" */
  readonly cursorLabel = input('');
  readonly cursorMove = output<Cell>();
  readonly cursorPlace = output<void>();
  readonly linkCancel = output<void>();
  private readonly keys = viewChild.required<ElementRef<HTMLElement>>('keys');

  constructor() {
    // picking starts with the keys at hand
    afterNextRender(() => this.keys().nativeElement.focus());
  }

  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.cursorMove.emit(step);
    else if (event.key === 'Enter' || event.key === ' ') this.cursorPlace.emit();
    else if (event.key === 'Escape') this.linkCancel.emit();
    else return;
    event.preventDefault();
    // Space would also start panning, and Esc clear the selection
    event.stopPropagation();
  }
}
