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

/** The length through waypoints, in cells, leg by leg */
export function lineRoute(waypoints: readonly Cell[]): VttRoute {
  let length = 0;
  for (let i = 1; i < waypoints.length; i++) {
    length += Math.hypot(waypoints[i].x - waypoints[i - 1].x, waypoints[i].y - waypoints[i - 1].y);
  }
  return { kind: 'line', waypoints: waypoints.map((w) => ({ ...w })), length };
}

/**
 * No grid drawn and nothing snaps (an overland map), but positions and distances are still in cells,
 * so `gridDistance` (1 mi) still prices them.
 */
export const gridlessGrid: VttGridGeometry = {
  type: 'none',
  snaps: false,
  measureSize: 0,
  cellsAt: rectCellsAt,
  cellAt: (grid, p) => floorCell(rectCellsAt(grid, p)),
  centerOf: rectCenterOf,
  place: (grid, at, grab, size) => clampCell(grid, { x: at.x - grab.x, y: at.y - grab.y }, size),
  measureAt: (at) => ({ ...at }),
  route: lineRoute,
  footprint: rectFootprint,
  covers: rectCovers,
};
