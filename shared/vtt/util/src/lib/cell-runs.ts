import { Cell, VttCellRect, VttCellRun, VttRoute } from '@ttrpg-ui/shared/vtt/models';
import { rectFootprint } from './grid/geometry';

/** "x,y" of a whole cell: the key of a set of cells */
export const cellId = (x: number, y: number): string => `${x},${y}`;

/** The runs a set of cells makes ("x,y" keys), sorted by row and merged */
export function runsOf(cells: Iterable<string>): VttCellRun[] {
  const byRow = new Map<number, number[]>();
  for (const key of cells) {
    const [x, y] = key.split(',').map(Number);
    const row = byRow.get(y) ?? [];
    row.push(x);
    byRow.set(y, row);
  }
  const runs: VttCellRun[] = [];
  for (const y of [...byRow.keys()].sort((a, b) => a - b)) {
    const xs = byRow.get(y)!.sort((a, b) => a - b);
    let from = xs[0];
    let to = xs[0];
    for (const x of xs.slice(1)) {
      if (x <= to + 1) {
        to = Math.max(to, x);
        continue;
      }
      runs.push([y, from, to]);
      from = to = x;
    }
    runs.push([y, from, to]);
  }
  return runs;
}

/** The cells ("x,y" keys) runs cover */
export function cellsOf(runs: readonly VttCellRun[]): Set<string> {
  const cells = new Set<string>();
  for (const [y, from, to] of runs) for (let x = from; x <= to; x++) cells.add(cellId(x, y));
  return cells;
}

export function countCells(runs: readonly VttCellRun[]): number {
  return runs.reduce((sum, [, from, to]) => sum + to - from + 1, 0);
}

export function rectRuns(rect: VttCellRect): VttCellRun[] {
  return Array.from({ length: rect.height }, (_, i) => [rect.y + i, rect.x, rect.x + rect.width - 1] as const);
}

export function runsContain(runs: readonly VttCellRun[], cell: Cell): boolean {
  return runs.some(([y, from, to]) => y === cell.y && cell.x >= from && cell.x <= to);
}

/** The whole cells on a straight line between two, both included (a Shift-drag) */
export function lineCells(from: Cell, to: Cell): Cell[] {
  const cells: Cell[] = [];
  let { x, y } = from;
  const dx = Math.abs(to.x - from.x);
  const dy = -Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1;
  const sy = from.y < to.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    cells.push({ x, y });
    if (x === to.x && y === to.y) return cells;
    const twice = 2 * error;
    if (twice >= dy) {
      error += dy;
      x += sx;
    }
    if (twice <= dx) {
      error += dx;
      y += sy;
    }
  }
}

/**
 * A drawing stroke on marked cells: the first cell decides. A stroke starting on an unmarked cell marks every cell
 * in it, one starting on a marked cell unmarks them; cells already that way stay as they are.
 */
export function applyStroke(marked: ReadonlySet<string>, stroke: readonly Cell[]): Set<string> {
  const next = new Set(marked);
  if (!stroke.length) return next;
  const mark = !marked.has(cellId(stroke[0].x, stroke[0].y));
  for (const cell of stroke) {
    const key = cellId(cell.x, cell.y);
    if (mark) next.add(key);
    else next.delete(key);
  }
  return next;
}

/**
 * A steps route with the steps that end on difficult terrain counted. `size`: the footprint at each step (its
 * top-left is the route's cell); a step is difficult when any part of it lands on terrain, as for a Large creature
 * squeezing through a 5 ft gap
 */
export function withTerrain(route: VttRoute, terrain: ReadonlySet<string>, size = 1): VttRoute {
  if (route.kind !== 'steps' || !terrain.size) return route;
  const onDifficult = route.cells
    .slice(1)
    .map((cell) => rectFootprint(cell, size).some((part) => terrain.has(cellId(part.x, part.y))));
  const difficult = onDifficult.filter(Boolean).length;
  return difficult ? { ...route, difficult, onDifficult } : route;
}

/** A distance as people read it: whole when it is, else up to two decimals ("17.35") */
export function formatAmount(value: number): string {
  return Number.isInteger(value) ? `${value}` : `${Math.round(value * 100) / 100}`;
}
