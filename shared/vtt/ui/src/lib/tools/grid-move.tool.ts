import { VttGridDraft, VttPoint } from '@ttrpg-ui/shared/vtt/models';
import { nearestCorner, scaleGrid, stretchGrid } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** a press that moves less than this (CSS pixels) is a click: it pins the corner there */
const CLICK_PX = 4;
/** how much a wheel turn resizes: 0.5% for a mouse notch (100 px), finer for a trackpad's small steps */
const WHEEL_PER_PX = 0.00005;

/**
 * Fitting the grid, step two, with the mouse:
 *  - drag slides the grid; on release, the corner nearest the pointer is pinned (it was the one dragged
 *    onto the map's)
 *  - click pins the corner nearest it
 *  - Shift + drag stretches the grid around the pin, so the point grabbed follows the pointer: grab a
 *    line far from the pin and pull it onto the map's
 *  - Shift + wheel resizes around the pin
 * The grid layer draws it as it changes (no Angular on pointer moves); `grid.move` goes out on release
 * (and for each wheel turn) with the new grid and pin.
 */
class GridMoveTool implements VttToolHandler {
  private start: { at: VttPoint; screen: VttPoint; grid: VttGridDraft; stretch: boolean } | null = null;
  private last: VttGridDraft | null = null;
  private moved = false;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    const grid = this.ctx.grid.current();
    if (!grid) return;
    this.start = { at: pointer.scene, screen: pointer.screen, grid, stretch: pointer.shift };
    this.last = null;
    this.moved = false;
    this.ctx.setCursor(pointer.shift ? 'ew-resize' : 'grabbing');
  }

  move(pointer: VttToolPointer): void {
    const start = this.start;
    if (!start) return;
    const movedPx = Math.hypot(pointer.screen.x - start.screen.x, pointer.screen.y - start.screen.y);
    if (!this.moved && movedPx < CLICK_PX) return;
    this.moved = true;
    const next = start.stretch ? stretchGrid(start.grid, start.at, pointer.scene) : this.slid(start, pointer.scene);
    // a stretch grabbed too near the pin has nothing to go by
    if (!next) return;
    this.last = next;
    this.ctx.grid.preview(next);
  }

  up(pointer: VttToolPointer): void {
    const start = this.start;
    const last = this.last;
    this.start = this.last = null;
    this.ctx.setCursor('grab');
    if (!start) return;
    let next: VttGridDraft | null;
    if (!this.moved) {
      // a click: pin the corner there
      next = { ...start.grid, pin: nearestCorner(start.grid, pointer.scene) };
    } else if (!last) {
      return;
    } else if (start.stretch) {
      next = last;
    } else {
      // the corner dragged onto the map's is the one under the pointer now
      next = { ...last, pin: nearestCorner(last, pointer.scene) };
    }
    this.ctx.grid.preview(next);
    this.ctx.emit.action('grid.move', next);
  }

  cancel(): void {
    const start = this.start;
    this.start = this.last = null;
    // back to where it was before the drag
    if (start) this.ctx.grid.preview(start.grid);
  }

  hover(pointer: VttToolPointer): void {
    if (!this.start) this.ctx.setCursor(pointer.shift ? 'ew-resize' : 'grab');
  }

  wheel(pointer: VttToolPointer, deltaPx: number): boolean {
    // without Shift the wheel zooms, as everywhere
    if (!pointer.shift || this.start) return false;
    const grid = this.ctx.grid.current();
    if (!grid) return true;
    const next = scaleGrid(grid, grid.cellPx * Math.exp(-deltaPx * WHEEL_PER_PX));
    this.ctx.grid.preview(next);
    this.ctx.emit.action('grid.move', next);
    return true;
  }

  private slid(start: { at: VttPoint; grid: VttGridDraft }, to: VttPoint): VttGridDraft {
    const { cellPx, gridOffset, pin, cells } = start.grid;
    const dx = to.x - start.at.x;
    const dy = to.y - start.at.y;
    // tenths of an image pixel: finer than anyone drags, coarse enough to read. Not wrapped to the first
    // cell, or the grid would jump a cell at the map's edge
    const toTenth = (v: number) => Math.round(v * 10) / 10;
    return {
      cellPx,
      gridOffset: { x: toTenth(gridOffset.x + dx), y: toTenth(gridOffset.y + dy) },
      ...(pin && { pin: { x: toTenth(pin.x + dx), y: toTenth(pin.y + dy) } }),
      ...(cells && { cells }),
    };
  }
}

export const gridMoveTool: VttToolFactory = { id: 'grid-move', create: (ctx) => new GridMoveTool(ctx) };
