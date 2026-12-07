import { Cell, VttRoute } from '@ttrpg-ui/shared/vtt/models';
import {
  clampCell,
  floorCell,
  rectCellsAt,
  rectCenterOf,
  rectCovers,
  rectFootprint,
  VttGridGeometry,
} from './geometry';

/**
 * The cells a straight line crosses (whole cells), both ends included. One cell per step along the
 * longer axis, diagonals allowed (Bresenham), so a line of n steps has n + 1 cells.
 */
export function cellsOnLine(from: Cell, to: Cell): Cell[] {
  let { x, y } = floorCell(from);
  const end = floorCell(to);
  const dx = Math.abs(end.x - x);
  const dy = -Math.abs(end.y - y);
  const stepX = x < end.x ? 1 : -1;
  const stepY = y < end.y ? 1 : -1;
  let error = dx + dy;
  const cells: Cell[] = [];
  for (;;) {
    cells.push({ x, y });
    if (x === end.x && y === end.y) return cells;
    const twiceError = 2 * error;
    if (twiceError >= dy) {
      error += dy;
      x += stepX;
    }
    if (twiceError <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

/** The cells along straight legs between waypoints, each corner once */
export function cellsThrough(waypoints: readonly Cell[]): Cell[] {
  if (waypoints.length === 0) return [];
  const cells = [floorCell(waypoints[0])];
  for (let i = 1; i < waypoints.length; i++) cells.push(...cellsOnLine(waypoints[i - 1], waypoints[i]).slice(1));
  return cells;
}

/** A path of cells as steps: how many moved straight and how many diagonally */
export function countSteps(cells: readonly Cell[]): VttRoute {
  let diagonal = 0;
  for (let i = 1; i < cells.length; i++) {
    if (cells[i].x !== cells[i - 1].x && cells[i].y !== cells[i - 1].y) diagonal++;
  }
  return { kind: 'steps', cells: [...cells], straight: Math.max(cells.length - 1 - diagonal, 0), diagonal };
}

export const squareGrid: VttGridGeometry = {
  type: 'square',
  snaps: true,
  measureSize: 1,
  cellsAt: rectCellsAt,
  cellAt: (grid, p) => floorCell(rectCellsAt(grid, p)),
  centerOf: rectCenterOf,
  // the nearest whole corner, so the token lands where most of it is under the pointer
  place: (grid, at, grab, size) =>
    clampCell(grid, { x: Math.round(at.x - grab.x), y: Math.round(at.y - grab.y) }, size),
  measureAt: floorCell,
  route: (waypoints) => countSteps(cellsThrough(waypoints)),
  footprint: rectFootprint,
  covers: rectCovers,
};
