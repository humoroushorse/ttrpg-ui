import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { form, FormField, max, min, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { VttGridDraft, VttSize } from '@ttrpg-ui/shared/vtt/models';
import {
  gridOnMap,
  nudgeGrid,
  resizeGrid,
  scaleGrid,
  setGridCells,
  VTT_CELL_PX_MAX,
  VTT_CELL_PX_MIN,
  VTT_CELLS_MAX,
} from '@ttrpg-ui/shared/vtt/util';
import { VttHoldDirective } from '../vtt-hold/vtt-hold.directive';

/** box: a block of cells sets the size; area: the grid's whole area and its squares; move: by hand */
export type VttGridFitMode = 'box' | 'area' | 'move';

/** the fine-tune slider spans this share either side of where it was centred */
const SLIDER_SPAN = 0.25;

/** Keys while fitting: arrows move the grid a pixel (Shift: 10); - and = resize it 0.1 px (Shift: 1, as _ and +) */
const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** cells (or squares) across and down, as typed; empty is null */
interface Counts {
  across: number | null;
  down: number | null;
}

/**
 * A form model over values from outside that, like a `[value]` binding, replaces a field only when its own
 * outside value changes: applying one field, or moving the grid, leaves a wrong value typed in another, with
 * its error
 */
function typedOver<T extends object>(outside: () => T): WritableSignal<T> {
  return linkedSignal<T, T>({
    source: outside,
    computation: (next, previous) => {
      if (!previous) return next;
      const changed = (Object.keys(next) as (keyof T)[]).filter((key) => next[key] !== previous.source[key]);
      if (!changed.length) return previous.value;
      const model = { ...previous.value };
      for (const key of changed) model[key] = next[key];
      return model;
    },
  });
}

/**
 * Fitting a scene's grid to its map (GMs): draw a box around some cells, or over the grid's whole area
 * and count its squares, then slide and resize the grid until it sits on the map's. Shows what will be
 * saved; the page saves it.
 */
@Component({
  selector: 'lib-vtt-grid-fit',
  imports: [
    DecimalPipe,
    FormField,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSliderModule,
    MatTooltipModule,
    VttHoldDirective,
  ],
  templateUrl: './vtt-grid-fit.component.html',
  styleUrl: './vtt-grid-fit.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown)': 'onKey($event)' },
})
export class VttGridFitComponent {
  readonly draft = input.required<VttGridDraft>();
  /** the map image's own size */
  readonly mapSize = input.required<VttSize>();
  readonly mode = input<VttGridFitMode>('box');
  /** how many cells the box goes around */
  readonly across = input(3);
  readonly down = input(3);
  readonly busy = input(false);

  readonly draftChange = output<VttGridDraft>();
  readonly modeChange = output<VttGridFitMode>();
  readonly boxCellsChange = output<{ across: number; down: number }>();
  readonly save = output<void>();
  readonly dismiss = output<void>();

  protected readonly limits = { cellPxMin: VTT_CELL_PX_MIN, cellPxMax: VTT_CELL_PX_MAX, cellsMax: VTT_CELLS_MAX };

  /** applied as they're typed */
  protected readonly boxCells = typedOver(() => this.boxCellsInUse());
  protected readonly boxCellsForm = form(this.boxCells, (cells) => {
    required(cells.across);
    SharedFormRules.wholeNumber(cells.across, { min: 1 });
    required(cells.down);
    SharedFormRules.wholeNumber(cells.down, { min: 1 });
  });

  /** a drawn grid's squares; applied once a field is left or Enter is pressed */
  protected readonly squares = typedOver(() => this.squaresInUse());
  protected readonly squaresForm = form(this.squares, (squares) => {
    required(squares.across);
    SharedFormRules.wholeNumber(squares.across, { min: 1, max: VTT_CELLS_MAX });
    required(squares.down);
    SharedFormRules.wholeNumber(squares.down, { min: 1, max: VTT_CELLS_MAX });
  });

  /** applied once the field is left or Enter is pressed; fractions allowed */
  protected readonly cellSize = typedOver<{ cellPx: number | null }>(() => ({ cellPx: this.draft().cellPx }));
  protected readonly cellSizeForm = form(this.cellSize, (size) => {
    required(size.cellPx);
    min(size.cellPx, VTT_CELL_PX_MIN);
    max(size.cellPx, VTT_CELL_PX_MAX);
  });

  /** the grid as it will be saved: its whole squares on the map (and in its drawn area) */
  protected readonly saved = computed(() => gridOnMap(this.mapSize(), this.draft()));
  /** where the slider is centred: the size when fitting started, or after a box or a jump past its ends */
  private readonly sliderCentre = signal(0);
  protected readonly range = computed(() => {
    const centre = this.sliderCentre();
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      min: round(Math.max(VTT_CELL_PX_MIN, centre * (1 - SLIDER_SPAN))),
      max: round(Math.min(VTT_CELL_PX_MAX, centre * (1 + SLIDER_SPAN))),
    };
  });

  constructor() {
    // re-centre when the size goes past the slider's ends (a new box, a stretch, a typed size)
    effect(() => {
      const cellPx = this.draft().cellPx;
      untracked(() => {
        const range = this.range();
        if (this.sliderCentre() === 0 || cellPx < range.min || cellPx > range.max) this.sliderCentre.set(cellPx);
      });
    });
    // fields shown again (another step, then back) start from what's in use, not a wrong value typed before
    effect(() => {
      this.mode();
      untracked(() => {
        this.boxCellsForm().reset(this.boxCellsInUse());
        this.squaresForm().reset(this.squaresInUse());
      });
    });
  }

  protected setCellPx(cellPx: number): void {
    if (Number.isFinite(cellPx) && cellPx !== this.draft().cellPx)
      this.draftChange.emit(scaleGrid(this.draft(), cellPx));
  }

  protected nudge(dx: number, dy: number): void {
    this.draftChange.emit(nudgeGrid(this.draft(), dx, dy));
  }

  protected resize(deltaPx: number): void {
    this.draftChange.emit(resizeGrid(this.draft(), deltaPx));
  }

  protected onCellSize(): void {
    const field = this.cellSizeForm.cellPx();
    field.markAsTouched();
    const cellPx = field.value();
    if (field.valid() && cellPx !== null) this.setCellPx(cellPx);
  }

  /** the other count stays the drawn grid's */
  protected onSquares(key: keyof Counts): void {
    const field = this.squaresForm[key]();
    field.markAsTouched();
    const count = field.value();
    const cells = this.draft().cells;
    if (!field.valid() || count === null || !cells) return;
    const across = key === 'across' ? count : cells.x;
    const down = key === 'down' ? count : cells.y;
    this.draftChange.emit(setGridCells(this.draft(), across, down));
  }

  /** the other count stays the page's */
  protected onBoxCells(key: keyof Counts): void {
    const field = this.boxCellsForm[key]();
    field.markAsTouched();
    const count = field.value();
    if (!field.valid() || count === null) return;
    this.boxCellsChange.emit({
      across: key === 'across' ? count : this.across(),
      down: key === 'down' ? count : this.down(),
    });
  }

  private boxCellsInUse(): Counts {
    return { across: this.across(), down: this.down() };
  }

  private squaresInUse(): Counts {
    const cells = this.draft().cells;
    return { across: cells?.x ?? null, down: cells?.y ?? null };
  }

  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    const step = event.shiftKey ? 10 : 1;
    const nudge = NUDGE[event.key];
    if (nudge) {
      event.preventDefault();
      this.nudge(nudge[0] * step, nudge[1] * step);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.resize(step / 10);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.resize(-step / 10);
    }
  }
}
