import { VttGridDraft, VttPoint, VttRect, VttSize } from '@ttrpg-ui/shared/vtt/models';

/** What a scene's grid may be (go_dnd checks the same) */
export const VTT_CELL_PX_MIN = 8;
export const VTT_CELL_PX_MAX = 1024;
export const VTT_CELLS_MAX = 500;

function clampCount(count: number): number {
  return Math.min(Math.max(Math.round(count), 1), VTT_CELLS_MAX);
}

function round(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

export function clampCellPx(cellPx: number): number {
  return round(Math.min(Math.max(cellPx, VTT_CELL_PX_MIN), VTT_CELL_PX_MAX), 3);
}

/**
 * The offset moved by whole cells to within the first cell, so cell (0, 0) is the first whole cell from
 * the map's top-left. A grid line every `cellPx` pixels is the same grid wherever it starts counting.
 * For saving: while fitting, the offset moves freely, or the grid would jump a cell at the map's edge
 */
export function normalizeOffset(offset: VttPoint, cellPx: number): VttPoint {
  const wrap = (v: number) => round(((v % cellPx) + cellPx) % cellPx, 2);
  return { x: wrap(offset.x), y: wrap(offset.y) };
}

/** A grid line through `through`, every `cellPx`: the one nearest `near`, so a resize doesn't jump a cell */
function lineNear(through: number, cellPx: number, near: number): number {
  return round(through + Math.round((near - through) / cellPx) * cellPx, 2);
}

/** The point resizing keeps in place: the pin, or else the grid's first corner */
function anchorOf(draft: VttGridDraft): VttPoint {
  return draft.pin ?? draft.gridOffset;
}

/** The grid corner nearest a point (scene pixels) */
export function nearestCorner(draft: VttGridDraft, at: VttPoint): VttPoint {
  const { cellPx, gridOffset } = draft;
  const snap = (v: number, offset: number) => offset + Math.round((v - offset) / cellPx) * cellPx;
  return { x: snap(at.x, gridOffset.x), y: snap(at.y, gridOffset.y) };
}

/**
 * The grid that puts `across` × `down` cells exactly in `box`, drawn around cells on the map, pinned at
 * the box's corner. Both directions are averaged: a box drawn by hand is rarely square to the pixel. The
 * error shrinks with the box: 1 px off over 3 cells is 0.33 px a cell (10 px by the 30th), over 10 cells
 * 0.1 px (3 px)
 */
export function fitGridToBox(box: VttRect, across: number, down: number): VttGridDraft {
  const cellPx = clampCellPx((box.width / Math.max(across, 1) + box.height / Math.max(down, 1)) / 2);
  const pin = { x: box.x, y: box.y };
  return { cellPx, gridOffset: normalizeOffset(pin, cellPx), pin };
}

/**
 * The grid a box drawn over its whole area makes, `across` squares wide: square cells, as many rows as
 * the box is tall, pinned at its corner
 */
export function fitGridToArea(box: VttRect, across: number): VttGridDraft {
  const columns = clampCount(across);
  const cellPx = clampCellPx(box.width / columns);
  const origin = { x: round(box.x, 2), y: round(box.y, 2) };
  return { cellPx, gridOffset: origin, pin: origin, cells: { x: columns, y: clampCount(box.height / cellPx) } };
}

/**
 * A drawn grid's square counts. A new count across keeps the grid's width, so the cells change size and
 * the rows follow its height; a new count down only adds or drops rows. Pinned at its top-left corner
 */
export function setGridCells(draft: VttGridDraft, across: number, down: number): VttGridDraft {
  const cells = draft.cells;
  if (!cells) return draft;
  const columns = clampCount(across);
  const rows = clampCount(down);
  if (columns === cells.x) return { ...draft, cells: { x: columns, y: rows } };
  const cellPx = clampCellPx((cells.x * draft.cellPx) / columns);
  const height = cells.y * draft.cellPx;
  return {
    cellPx,
    gridOffset: draft.gridOffset,
    pin: draft.gridOffset,
    cells: { x: columns, y: rows === cells.y ? clampCount(height / cellPx) : rows },
  };
}

/** The grid (and its pin) moved by (dx, dy) image pixels, past the map's edge if need be */
export function nudgeGrid(draft: VttGridDraft, dx: number, dy: number): VttGridDraft {
  return {
    cellPx: draft.cellPx,
    gridOffset: { x: round(draft.gridOffset.x + dx, 2), y: round(draft.gridOffset.y + dy, 2) },
    ...(draft.pin && { pin: { x: draft.pin.x + dx, y: draft.pin.y + dy } }),
    ...(draft.cells && { cells: draft.cells }),
  };
}

/** The grid at another cell size, its pin (or first corner) staying put and its origin near where it was */
export function scaleGrid(draft: VttGridDraft, cellPx: number): VttGridDraft {
  const size = clampCellPx(cellPx);
  const anchor = anchorOf(draft);
  return {
    cellPx: size,
    gridOffset: {
      x: lineNear(anchor.x, size, draft.gridOffset.x),
      y: lineNear(anchor.y, size, draft.gridOffset.y),
    },
    ...(draft.pin && { pin: draft.pin }),
    ...(draft.cells && { cells: draft.cells }),
  };
}

/** A grid as a scene saves it */
export interface VttGridPlacement {
  cellPx: number;
  gridOffset: VttPoint;
  widthCells: number;
  heightCells: number;
}

/**
 * The grid as it's saved: only its whole squares on the map (and in its drawn area, when it has one),
 * cell (0, 0) the first of them. The excess, off the map or past the area, is clipped
 */
export function gridOnMap(map: VttSize, draft: VttGridDraft): VttGridPlacement {
  const cellPx = draft.cellPx;
  const axis = (offset: number, length: number, limit: number | undefined) => {
    // squares counted from the grid's origin: the first whose left edge is on the map, and one past the
    // last whose right edge is. A hair of slack, so a line exactly on the edge counts
    let first = Math.ceil(-offset / cellPx - 1e-6);
    let end = Math.floor((length - offset) / cellPx + 1e-6);
    if (limit !== undefined) {
      first = Math.max(first, 0);
      end = Math.min(end, limit);
    }
    const count = Math.min(Math.max(end - first, 1), VTT_CELLS_MAX);
    return { offset: round(offset + first * cellPx, 2) || 0, count };
  };
  const x = axis(draft.gridOffset.x, map.width, draft.cells?.x);
  const y = axis(draft.gridOffset.y, map.height, draft.cells?.y);
  return { cellPx, gridOffset: { x: x.offset, y: y.offset }, widthCells: x.count, heightCells: y.count };
}

/** The cells a little bigger or smaller, the pin (or first corner) staying put */
export function resizeGrid(draft: VttGridDraft, deltaPx: number): VttGridDraft {
  return scaleGrid(draft, draft.cellPx + deltaPx);
}

/**
 * The grid stretched around its pin so the point grabbed at `grab` (on the grid `start`) is now at `to`.
 * Both directions count, weighted by how far the point is from the pin along each. Null when the point is
 * within a cell of the pin: too close for the stretch to mean anything
 */
export function stretchGrid(start: VttGridDraft, grab: VttPoint, to: VttPoint): VttGridDraft | null {
  const anchor = anchorOf(start);
  // in cells
  const grabFromPin = { x: (grab.x - anchor.x) / start.cellPx, y: (grab.y - anchor.y) / start.cellPx };
  const lengthSquared = grabFromPin.x * grabFromPin.x + grabFromPin.y * grabFromPin.y;
  if (lengthSquared < 1) return null;
  // the cell size that brings that point closest to `to` (least squares along grabFromPin)
  const cellPx = ((to.x - anchor.x) * grabFromPin.x + (to.y - anchor.y) * grabFromPin.y) / lengthSquared;
  return scaleGrid(start, cellPx);
}

/** How many whole cells of the grid fit on the map, within what a scene may have */
export function gridCellsFor(map: VttSize, draft: VttGridDraft): { widthCells: number; heightCells: number } {
  // a hair of slack, so a grid that ends exactly on the map's edge keeps its last cell
  const count = (length: number, offset: number) =>
    Math.min(Math.max(Math.floor((length - offset) / draft.cellPx + 1e-6), 1), VTT_CELLS_MAX);
  return {
    widthCells: count(map.width, draft.gridOffset.x),
    heightCells: count(map.height, draft.gridOffset.y),
  };
}
