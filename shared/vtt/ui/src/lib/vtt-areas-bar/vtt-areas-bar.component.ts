import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Cell, VttAreaMode, VttPoint } from '@ttrpg-ui/shared/vtt/models';

const MODES: readonly { mode: VttAreaMode; label: string; icon: string }[] = [
  { mode: 'select', label: 'Pick an area (again: the next one there)', icon: 'ads_click' },
  { mode: 'move', label: 'Drag an area to move it', icon: 'open_with' },
];
const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/**
 * The Areas tool's flyout: whether a press picks an area or drags one, and the keyboard's way to do both, a box with
 * the area picked (Space picks the next, Shift + Space the one before; arrows move it a cell; Enter redraws it;
 * Delete removes it; Shift + F10 its menu). The page keeps what's picked; this says what was asked for.
 */
@Component({
  selector: 'lib-vtt-areas-bar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './vtt-areas-bar.component.html',
  styleUrl: './vtt-areas-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttAreasBarComponent {
  readonly mode = input.required<VttAreaMode>();
  /** "Rubble, difficult terrain": what's picked, or empty */
  readonly picked = input('');
  readonly modeChange = output<VttAreaMode>();
  /** 1: the next area; -1: the one before */
  readonly pick = output<1 | -1>();
  readonly pickedMove = output<Cell>();
  readonly pickedRedraw = output<void>();
  readonly pickedRemove = output<void>();
  /** where to open the picked area's menu (page pixels) */
  readonly pickedMenu = output<VttPoint>();
  protected readonly modes = MODES;

  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.pickedMove.emit(step);
    else if (event.key === ' ') this.pick.emit(event.shiftKey ? -1 : 1);
    else if (event.key === 'Enter') this.pickedRedraw.emit();
    else if (event.key === 'Delete' || event.key === 'Backspace') this.pickedRemove.emit();
    else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      const box = (event.target as HTMLElement).getBoundingClientRect();
      this.pickedMenu.emit({ x: box.right, y: box.top });
    } else return;
    event.preventDefault();
    // the page's keys: Space would pan, Delete remove the selected tokens
    event.stopPropagation();
  }
}
