import { Cell, VttCellRect, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { sameCell } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** The whole cells from one corner cell to the other, both included, kept on the scene */
function rectOf(scene: VttScene, from: Cell, to: Cell): VttCellRect {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max - 1);
  const left = clamp(Math.min(from.x, to.x), scene.widthCells);
  const top = clamp(Math.min(from.y, to.y), scene.heightCells);
  const right = clamp(Math.max(from.x, to.x), scene.widthCells);
  const bottom = clamp(Math.max(from.y, to.y), scene.heightCells);
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Drag over some cells to mark them (an arrival zone; a game's own areas). Emits `cells.box` with the
 * cells covered, corners included; a click marks one cell.
 */
class CellsBoxTool implements VttToolHandler {
  private start: Cell | null = null;
  private end: Cell | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    this.start = this.end = pointer.cell;
    this.show();
  }

  move(pointer: VttToolPointer): void {
    // only when the cell changes: the pointer moves hundreds of times, the cell a few
    if (!this.start || (this.end && sameCell(this.end, pointer.cell))) return;
    this.end = pointer.cell;
    this.show();
  }

  up(pointer: VttToolPointer): void {
    const start = this.start;
    const scene = this.ctx.scene();
    this.cancel();
    if (start && scene) this.ctx.emit.action('cells.box', rectOf(scene, start, pointer.cell));
  }

  cancel(): void {
    this.start = this.end = null;
    this.ctx.preview.clear();
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }

  private show(): void {
    const scene = this.ctx.scene();
    if (!scene || !this.start || !this.end) return;
    const cells = rectOf(scene, this.start, this.end);
    const { cellPx, gridOffset } = scene;
    const box = {
      x: gridOffset.x + cells.x * cellPx,
      y: gridOffset.y + cells.y * cellPx,
      width: cells.width * cellPx,
      height: cells.height * cellPx,
    };
    this.ctx.preview.showBox(box, `${cells.width} × ${cells.height}`);
  }
}

export const cellsBoxTool: VttToolFactory = { id: 'cells-box', create: (ctx) => new CellsBoxTool(ctx) };
