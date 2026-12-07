import { Cell, VttPoint, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { cellKey, floorCell, geometryOf, sameCell } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';
import { previewRoute } from './route-preview';

interface Drag {
  token: VttToken;
  /** where on the token it was grabbed, in cells from its corner */
  grab: Cell;
  origin: Cell;
  target: Cell;
}

/** Off the grid: kept to a hundredth of a cell, so positions stay short */
const UNSNAPPED = geometryOf({ gridType: 'none' });
const hundredths = (cell: Cell): Cell => ({ x: Math.round(cell.x * 100) / 100, y: Math.round(cell.y * 100) / 100 });

/**
 * Press a token to select it; drag one you may move (the server said so) to show its path and
 * distance, and drop to move it. Press empty space to clear the selection, and drag it to pan (one
 * finger on a phone). Option-click (Alt) a token for its quick reference, leaving the selection as it is.
 * Hold Cmd (Ctrl) while dragging to drop it off the grid, where the pointer is; read on each move, not at the
 * press, since Ctrl-click is a right click on macOS.
 */

class SelectTool implements VttToolHandler {
  private drag: Drag | null = null;
  private pan: VttPoint | null = null;
  private hoverKey = '';

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    const token = this.ctx.tokens.tokenAt(pointer.cells);
    if (token && pointer.alt) {
      this.ctx.emit.quickLook(token.id);
      return;
    }
    this.ctx.emit.select(token?.id ?? null);
    if (token?.canMove) {
      this.drag = {
        token,
        grab: { x: pointer.cells.x - token.cell.x, y: pointer.cells.y - token.cell.y },
        origin: token.cell,
        target: token.cell,
      };
      this.ctx.tokens.startDrag(token.id);
      this.ctx.setCursor('grabbing');
    } else if (!token) {
      this.pan = pointer.screen;
    }
  }

  move(pointer: VttToolPointer): void {
    if (this.pan) {
      this.ctx.panBy(pointer.screen.x - this.pan.x, pointer.screen.y - this.pan.y);
      this.pan = pointer.screen;
      return;
    }
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    const drag = this.drag;
    if (!drag || !scene || !geometry) return;
    const placing = pointer.mod ? UNSNAPPED : geometry;
    const target = hundredths(placing.place(scene, pointer.cells, drag.grab, drag.token.sizeCells));
    // only when the spot changes: the pointer moves hundreds of times, the cell a few
    if (sameCell(target, drag.target)) return;
    drag.target = target;
    this.ctx.tokens.dragTo(drag.token.id, target);
    previewRoute(this.ctx, [drag.origin, target], drag.token.sizeCells);
  }

  up(): void {
    this.pan = null;
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.ctx.preview.clear();
    const moved = !sameCell(drag.target, drag.origin);
    this.ctx.tokens.endDrag(drag.token.id, moved);
    if (moved) this.ctx.emit.move(drag.token.id, drag.target);
    this.ctx.setCursor('grab');
    this.hoverKey = '';
  }

  cancel(): void {
    this.pan = null;
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.ctx.preview.clear();
    this.ctx.tokens.endDrag(drag.token.id, false);
    this.ctx.setCursor('');
    this.hoverKey = '';
  }

  hover(pointer: VttToolPointer): void {
    const key = cellKey(floorCell(pointer.cells));
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    const token = this.ctx.tokens.tokenAt(pointer.cells);
    this.ctx.setCursor(token ? (token.canMove ? 'grab' : 'pointer') : '');
  }
}

export const selectTool: VttToolFactory = { id: 'select', create: (ctx) => new SelectTool(ctx) };
