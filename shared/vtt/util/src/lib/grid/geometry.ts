import { Cell, VttGridType, VttPoint, VttRoute, VttScene } from '@ttrpg-ui/shared/vtt/models';

/** The parts of a scene its grid math needs */
export type VttGrid = Pick<VttScene, 'cellPx' | 'gridOffset' | 'widthCells' | 'heightCells'>;

/**
 * How one kind of grid tiles and connects: everything the canvas and its tools know about cells goes
 * through one of these, so a new grid (hex) is a new object here, not changes all over. What a route
 * costs is the game's rule (`VttSystem.distance`), not the grid's.
 */
export interface VttGridGeometry {
  readonly type: VttGridType;
  /** Whether a dropped token snaps to a cell */
  readonly snaps: boolean;
  /** How big the spot a measure starts and ends on is, in cells: a whole cell, or a point (0) */
  readonly measureSize: number;
  /** The point in cells, fractions kept, under a point in scene pixels */
  cellsAt(grid: VttGrid, point: VttPoint): Cell;
  /** The whole cell a point in scene pixels is in (on a gridless scene, a bucket for finding tokens) */
  cellAt(grid: VttGrid, point: VttPoint): Cell;
  /** Scene pixels of the middle of a footprint `size` cells across, placed at `cell` */
  centerOf(grid: VttGrid, cell: Cell, size: number): VttPoint;
  /** Where a token `size` cells across goes when the point grabbed `grab` from its corner is at `at` */
  place(grid: VttGrid, at: Cell, grab: Cell, size: number): Cell;
  /** Where a measure starts or ends for a pointer at `at` (cells) */
  measureAt(at: Cell): Cell;
  /** The way through waypoints (at least one), counted so the game system can price it */
  route(waypoints: readonly Cell[]): VttRoute;
  /** The whole cells a footprint touches */
  footprint(cell: Cell, size: number): Cell[];
  /** Whether a point in cells is on a footprint */
  covers(cell: Cell, size: number, at: Cell): boolean;
}

export function floorCell(cell: Cell): Cell {
  return { x: Math.floor(cell.x), y: Math.floor(cell.y) };
}

export function sameCell(cell: Cell, other: Cell): boolean {
  return cell.x === other.x && cell.y === other.y;
}

export function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

/** The top-left moved so a footprint `size` cells across stays on the scene */
export function clampCell(grid: VttGrid, cell: Cell, size: number): Cell {
  return {
    x: Math.min(Math.max(cell.x, 0), Math.max(grid.widthCells - size, 0)),
    y: Math.min(Math.max(cell.y, 0), Math.max(grid.heightCells - size, 0)),
  };
}

/** The point in cells, clamped onto the scene */
export function clampPoint(grid: VttGrid, at: Cell): Cell {
  return clampCell(grid, at, 0);
}

/** Square-cell math the square and gridless geometries share */
export function rectCellsAt(grid: VttGrid, point: VttPoint): Cell {
  return { x: (point.x - grid.gridOffset.x) / grid.cellPx, y: (point.y - grid.gridOffset.y) / grid.cellPx };
}

export function rectCenterOf(grid: VttGrid, cell: Cell, size: number): VttPoint {
  return {
    x: grid.gridOffset.x + (cell.x + size / 2) * grid.cellPx,
    y: grid.gridOffset.y + (cell.y + size / 2) * grid.cellPx,
  };
}

export function rectFootprint(cell: Cell, size: number): Cell[] {
  const cells: Cell[] = [];
  // a zero-size footprint (a point) still sits in one cell
  const endX = Math.max(Math.ceil(cell.x + size), Math.floor(cell.x) + 1);
  const endY = Math.max(Math.ceil(cell.y + size), Math.floor(cell.y) + 1);
  for (let y = Math.floor(cell.y); y < endY; y++) {
    for (let x = Math.floor(cell.x); x < endX; x++) cells.push({ x, y });
  }
  return cells;
}

export function rectCovers(cell: Cell, size: number, at: Cell): boolean {
  return at.x >= cell.x && at.x < cell.x + size && at.y >= cell.y && at.y < cell.y + size;
}
