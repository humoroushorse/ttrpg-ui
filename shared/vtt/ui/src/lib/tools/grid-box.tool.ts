import { VttPoint, VttRect } from '@ttrpg-ui/shared/vtt/models';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** a box smaller than this (scene pixels) was a click, not a box */
const MIN_BOX_PX = 4;

function boxOf(from: VttPoint, to: VttPoint): VttRect {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  };
}

/**
 * Fitting the grid, step one: drag a box around some cells on the map. Emits `grid.box` with the box in
 * scene pixels; the page knows how many cells it covers and fits the grid to it.
 */
class GridBoxTool implements VttToolHandler {
  private start: VttPoint | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    this.start = pointer.scene;
  }

  move(pointer: VttToolPointer): void {
    if (!this.start) return;
    const box = boxOf(this.start, pointer.scene);
    this.ctx.preview.showBox(box, `${Math.round(box.width)} × ${Math.round(box.height)} px`);
  }

  up(pointer: VttToolPointer): void {
    const start = this.start;
    this.cancel();
    if (!start) return;
    const box = boxOf(start, pointer.scene);
    if (box.width >= MIN_BOX_PX && box.height >= MIN_BOX_PX) this.ctx.emit.action('grid.box', box);
  }

  cancel(): void {
    this.start = null;
    this.ctx.preview.clear();
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }
}

export const gridBoxTool: VttToolFactory = { id: 'grid-box', create: (ctx) => new GridBoxTool(ctx) };
