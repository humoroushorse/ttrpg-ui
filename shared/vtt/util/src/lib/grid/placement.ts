import { Cell } from '@ttrpg-ui/shared/vtt/models';
import { cellKey, clampCell, VttGrid, VttGridGeometry } from './geometry';

/** A footprint already on the scene */
export interface VttOccupant {
  cell: Cell;
  sizeCells: number;
}

/**
 * The nearest spot to `start` where a footprint `size` cells across covers no other token's cells, in
 * rings outward. `start` itself (clamped onto the scene) when the scene is full.
 */
export function nearestFreeCell(
  grid: VttGrid,
  geometry: VttGridGeometry,
  occupants: Iterable<VttOccupant>,
  start: Cell,
  size: number,
): Cell {
  const taken = new Set<string>();
  for (const o of occupants) for (const c of geometry.footprint(o.cell, o.sizeCells)) taken.add(cellKey(c));
  const origin = clampCell(grid, { x: Math.round(start.x), y: Math.round(start.y) }, size);
  const free = (cell: Cell) => geometry.footprint(cell, size).every((f) => !taken.has(cellKey(f)));
  const maxRing = Math.max(grid.widthCells, grid.heightCells);
  for (let ring = 0; ring <= maxRing; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        // the ring's edge only; the inside was tried already
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const cell = { x: origin.x + dx, y: origin.y + dy };
        const placed = clampCell(grid, cell, size);
        if (placed.x !== cell.x || placed.y !== cell.y) continue;
        if (free(cell)) return cell;
      }
    }
  }
  return origin;
}
