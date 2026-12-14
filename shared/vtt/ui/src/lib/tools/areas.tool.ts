import { Cell, VttArea, VttPoint } from '@ttrpg-ui/shared/vtt/models';
import { cellKey, cellsOf, floorCell } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** A press that moves less than this (CSS pixels) is a click */
const CLICK_SLOP_PX = 4;

interface Press {
  cell: Cell;
  screen: VttPoint;
  /** the area being slid (Move), and how far so far in whole cells */
  area: VttArea | null;
  delta: Cell;
}

/** How far an area's cells may slide and stay on a scene width × height */
function keptOnScene(area: VttArea, delta: Cell, width: number, height: number): Cell {
  const ys = area.runs.map(([y]) => y);
  const lefts = area.runs.map(([, from]) => from);
  const rights = area.runs.map(([, , to]) => to);
  const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);
  return {
    x: clamp(delta.x, -Math.min(...lefts), width - 1 - Math.max(...rights)),
    y: clamp(delta.y, -Math.min(...ys), height - 1 - Math.max(...ys)),
  };
}

/** "2 right, 1 up" */
function describeDelta(delta: Cell): string {
  const parts = [
    delta.x ? `${Math.abs(delta.x)} ${delta.x > 0 ? 'right' : 'left'}` : '',
    delta.y ? `${Math.abs(delta.y)} ${delta.y > 0 ? 'down' : 'up'}` : '',
  ];
  return parts.filter(Boolean).join(', ') || 'not moved';
}

/**
 * Pick and slide areas (the page's `areaMode`). Select: a click picks the named area there, and again the next one
 * under it (overlapping areas each get a turn); empty map picks none. Move: a press on an area the viewer may move
 * picks it and drags it, whole cells at a time and kept on the scene; letting go sends `areas.move` ({ areaId, dx,
 * dy }). Picking sends `areas.select` (the area's id, or null). The page saves the move and owns the selection.
 */
class AreasTool implements VttToolHandler {
  private press: Press | null = null;
  private hoverKey = '';

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    const here = this.pickable(pointer.cell);
    let area: VttArea | null = null;
    if (this.ctx.areaMode() === 'move') {
      const selected = here.find((a) => a.selected && a.canMove);
      area = selected ?? here.find((a) => a.canMove) ?? null;
      if (area && !area.selected) this.ctx.emit.action('areas.select', area.id);
      if (area) this.ctx.setCursor('grabbing');
    }
    this.press = { cell: pointer.cell, screen: pointer.screen, area, delta: { x: 0, y: 0 } };
  }

  move(pointer: VttToolPointer): void {
    const press = this.press;
    const scene = this.ctx.scene();
    if (!press?.area || !scene) return;
    const wanted = { x: pointer.cell.x - press.cell.x, y: pointer.cell.y - press.cell.y };
    const delta = keptOnScene(press.area, wanted, scene.widthCells, scene.heightCells);
    if (delta.x === press.delta.x && delta.y === press.delta.y) return;
    press.delta = delta;
    this.showMove(press.area, delta);
  }

  up(pointer: VttToolPointer): void {
    const press = this.press;
    this.cancel();
    if (!press) return;
    if (press.area) {
      this.ctx.setCursor('grab');
      const { x: dx, y: dy } = press.delta;
      if (dx || dy) this.ctx.emit.action('areas.move', { areaId: press.area.id, dx, dy });
      return;
    }
    const moved = Math.hypot(pointer.screen.x - press.screen.x, pointer.screen.y - press.screen.y);
    if (moved > CLICK_SLOP_PX) return;
    // again on the same spot: the next area under it
    const here = this.pickable(pointer.cell);
    const at = here.findIndex((a) => a.selected);
    this.ctx.emit.action('areas.select', here.length ? here[(at + 1) % here.length].id : null);
  }

  cancel(): void {
    this.press = null;
    this.ctx.preview.clear();
  }

  hover(pointer: VttToolPointer): void {
    const key = cellKey(floorCell(pointer.cells));
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    const here = this.ctx.areas.at(pointer.cell);
    const movable = this.ctx.areaMode() === 'move' && here.some((a) => a.canMove);
    const pickable = here.some((a) => a.pickable !== false);
    this.ctx.setCursor(movable ? 'grab' : pickable ? 'pointer' : '');
    const ids = here.map((area) => area.id);
    this.ctx.areas.highlight(ids);
    this.ctx.emit.areasHover(ids, ids.length ? pointer.screen : null);
  }

  private pickable(cell: Cell): VttArea[] {
    return this.ctx.areas.at(cell).filter((area) => area.pickable !== false);
  }

  /** where the area would go: its cells there, and how far */
  private showMove(area: VttArea, delta: Cell): void {
    const scene = this.ctx.scene();
    if (!scene) return;
    const cells = [...cellsOf(area.runs)].map((key) => {
      const [x, y] = key.split(',').map(Number);
      return { x: x + delta.x, y: y + delta.y };
    });
    const top = Math.min(...cells.map((c) => c.y));
    const right = Math.max(...cells.map((c) => c.x));
    const labelAt = { x: scene.gridOffset.x + (right + 1) * scene.cellPx, y: scene.gridOffset.y + top * scene.cellPx };
    const route = { kind: 'steps' as const, cells: [], straight: 0, diagonal: 0 };
    this.ctx.preview.show(route, cells, [], `${area.name ?? 'Area'}: ${describeDelta(delta)}`, { labelAt });
  }
}

export const areasTool: VttToolFactory = { id: 'areas', create: (ctx) => new AreasTool(ctx) };
