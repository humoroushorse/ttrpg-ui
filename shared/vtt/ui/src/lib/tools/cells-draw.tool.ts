import { Cell, VttMeasureKind, VttShape } from '@ttrpg-ui/shared/vtt/models';
import { drawnShape, lineCells, measureView, sameCell, shapeRules } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** a drawn shape's outline and size, as the measure of that kind draws them */
const MEASURE_OF: Readonly<Record<VttShape['kind'], VttMeasureKind>> = {
  line: 'ruler',
  circle: 'circle',
  cone: 'cone',
  square: 'square',
};

/**
 * Mark cells (a game's areas), with the page's pen (`cellsPen`). The brush: a click marks one cell, a drag every cell
 * the pointer passes, and Shift-drag a straight line from where it was pressed to where it's let go; each stroke goes
 * out as `cells.stroke` (its cells, the first one first: the page decides from it whether the stroke marks or
 * unmarks). A shape (circle, cone, square, line) is dragged out as the measure of that kind is, snapped and covering
 * cells by the viewer's measure settings, and goes out as `cells.shape` ({ cells, mark }). As many as wanted, then
 * the page's Done or Esc.
 */
class CellsDrawTool implements VttToolHandler {
  private stroke: Cell[] = [];
  private line = false;
  /** a shape being dragged out: where it was pressed (cells, fractions kept), and the cells it covers so far */
  private shape: { from: Cell; cells: Cell[] } | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    if (!this.onScene(pointer.cell)) return;
    if (this.ctx.cellsPen().shape !== 'brush') {
      this.shape = { from: pointer.cells, cells: [] };
      this.showShape(pointer);
      return;
    }
    this.stroke = [pointer.cell];
    this.line = pointer.shift;
    this.show();
  }

  move(pointer: VttToolPointer): void {
    if (this.shape) {
      this.showShape(pointer);
      return;
    }
    const last = this.stroke.at(-1);
    // only when the cell changes: the pointer moves hundreds of times, the cell a few
    if (!last || sameCell(last, pointer.cell) || !this.onScene(pointer.cell)) return;
    if (this.line) {
      this.stroke = lineCells(this.stroke[0], pointer.cell);
    } else {
      // a fast drag skips cells between two moves: fill the gap
      for (const cell of lineCells(last, pointer.cell).slice(1)) {
        if (!this.stroke.some((seen) => sameCell(seen, cell))) this.stroke.push(cell);
      }
    }
    this.show();
  }

  up(): void {
    const shape = this.shape;
    const stroke = this.stroke;
    this.cancel();
    if (shape?.cells.length)
      this.ctx.emit.action('cells.shape', { cells: shape.cells, mark: this.ctx.cellsPen().mark });
    else if (stroke.length) this.ctx.emit.action('cells.stroke', stroke);
  }

  cancel(): void {
    this.stroke = [];
    this.shape = null;
    this.ctx.preview.clear();
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }

  private onScene(cell: Cell): boolean {
    const scene = this.ctx.scene();
    return !!scene && cell.x >= 0 && cell.y >= 0 && cell.x < scene.widthCells && cell.y < scene.heightCells;
  }

  private show(): void {
    const scene = this.ctx.scene();
    const last = this.stroke.at(-1);
    if (!scene || !last) return;
    const count = this.stroke.length;
    // the count beside the last cell
    const at = {
      x: scene.gridOffset.x + (last.x + 0.5) * scene.cellPx,
      y: scene.gridOffset.y + (last.y + 0.5) * scene.cellPx,
    };
    const route = { kind: 'steps' as const, cells: this.stroke, straight: 0, diagonal: 0 };
    this.ctx.preview.show(route, this.stroke, [at], count === 1 ? '1 cell' : `${count} cells`);
  }

  /** the shape's outline and size as a measure's, and the cells it covers: lit to mark, red with a cross to unmark */
  private showShape(pointer: VttToolPointer): void {
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    const shape = this.shape;
    const pen = this.ctx.cellsPen();
    if (!scene || !geometry || !shape || pen.shape === 'brush') return;
    const { system } = this.ctx;
    const rules = shapeRules(this.ctx.measure.settings(), system);
    const drawn = drawnShape(pen.shape, shape.from, pointer.cells, pointer.mod, geometry, rules, scene);
    shape.cells = drawn.cells;
    const measure = { kind: MEASURE_OF[pen.shape], from: drawn.shape.from, to: drawn.shape.to };
    const view = measureView({ scene, geometry, system, terrain: this.ctx.terrain(), rules }, measure, {
      squares: false,
      outline: true,
    });
    const count = drawn.cells.length === 1 ? '1 cell' : `${drawn.cells.length} cells`;
    const label = `${view.label}, ${pen.mark ? 'marks' : 'unmarks'} ${count}`;
    const extras = pen.mark ? view : { ...view, blocked: drawn.cells };
    this.ctx.preview.show(view.route, pen.mark ? drawn.cells : [], view.line, label, extras);
  }
}

export const cellsDrawTool: VttToolFactory = { id: 'cells-draw', create: (ctx) => new CellsDrawTool(ctx) };
