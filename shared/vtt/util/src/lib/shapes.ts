import { Cell, VttCoverRule, VttShape, VttShapeOrigin } from '@ttrpg-ui/shared/vtt/models';

// Shapes on the grid, in cells (fractions kept): what the measure tools draw and what an area's drawing can mark.
// A shape runs from its origin (`from`) toward the pointer (`to`).

const EPS = 1e-9;

/**
 * Its size in cells: a line's length, a circle's radius, a cone's length (as wide at its end as it is long, D&D's
 * rule), a square's side
 */
export function shapeSize(shape: VttShape): number {
  const dx = shape.to.x - shape.from.x;
  const dy = shape.to.y - shape.from.y;
  return shape.kind === 'square' ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy);
}

/** A cone's corners: its point, then the two ends of its far edge */
export function coneCorners(shape: VttShape): [Cell, Cell, Cell] {
  const { from, to } = shape;
  const length = shapeSize(shape);
  if (length < EPS) return [from, from, from];
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const half = length / 2;
  return [from, { x: to.x - uy * half, y: to.y + ux * half }, { x: to.x + uy * half, y: to.y - ux * half }];
}

/** A square's corners, clockwise from its origin, growing toward the pointer */
export function squareCorners(shape: VttShape): [Cell, Cell, Cell, Cell] {
  const side = shapeSize(shape);
  const sx = shape.to.x >= shape.from.x ? 1 : -1;
  const sy = shape.to.y >= shape.from.y ? 1 : -1;
  const { x, y } = shape.from;
  return [
    { x, y },
    { x: x + sx * side, y },
    { x: x + sx * side, y: y + sy * side },
    { x, y: y + sy * side },
  ];
}

function inTriangle(p: Cell, [a, b, c]: [Cell, Cell, Cell]): boolean {
  const side = (u: Cell, v: Cell) => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x);
  const d1 = side(a, b);
  const d2 = side(b, c);
  const d3 = side(c, a);
  const negative = d1 < -EPS || d2 < -EPS || d3 < -EPS;
  const positive = d1 > EPS || d2 > EPS || d3 > EPS;
  return !(negative && positive);
}

/** Whether a point in cells is inside the shape, edges included (a line has no inside) */
export function shapeHas(shape: VttShape, p: Cell): boolean {
  switch (shape.kind) {
    case 'circle':
      return Math.hypot(p.x - shape.from.x, p.y - shape.from.y) <= shapeSize(shape) + EPS;
    case 'cone':
      return shapeSize(shape) > EPS && inTriangle(p, coneCorners(shape));
    case 'square': {
      const corners = squareCorners(shape);
      const xs = corners.map((c) => c.x);
      const ys = corners.map((c) => c.y);
      return (
        p.x >= Math.min(...xs) - EPS &&
        p.x <= Math.max(...xs) + EPS &&
        p.y >= Math.min(...ys) - EPS &&
        p.y <= Math.max(...ys) + EPS
      );
    }
    case 'line':
      return false;
  }
}

/** How far a square is in moves, `across` and `down` from a shape's start (VttSystem.shapeMoves) */
export type VttShapeMoves = (across: number, down: number) => number;
/** A cone is as wide at its end as it is long: its sides are this far off its middle */
const CONE_HALF_ANGLE_TAN = 0.5;
/** squares from the start along one axis: 1 for those touching a corner start, 0 for a middle start's own */
const squaresFrom = (middle: number, start: number) => Math.max(Math.ceil(Math.abs(middle - start) - EPS), 0);
/** within its size in moves, and a cone's inside its angle (its start's own square isn't) */
function inMoves(shape: VttShape, middle: Cell, moves: VttShapeMoves): boolean {
  const { from } = shape;
  if (moves(squaresFrom(middle.x, from.x), squaresFrom(middle.y, from.y)) > shapeSize(shape) + EPS) return false;
  if (shape.kind !== 'cone') return true;
  const length = shapeSize(shape);
  if (length < EPS) return false;
  const ux = (shape.to.x - from.x) / length;
  const uy = (shape.to.y - from.y) / length;
  const dx = middle.x - from.x;
  const dy = middle.y - from.y;
  const along = dx * ux + dy * uy;
  return along > EPS && Math.abs(dx * uy - dy * ux) <= along * CONE_HALF_ANGLE_TAN + EPS;
}
/**
 * The whole cells inside it, on a scene `width` × `height`: by each cell's middle, by half its area (4 × 4 samples),
 * or by moves (`moves`; a square's are its whole cells, as by their middle)
 */
export function shapeCells(
  shape: VttShape,
  rule: VttCoverRule,
  width: number,
  height: number,
  moves: VttShapeMoves = Math.max,
): Cell[] {
  if (shape.kind === 'line') return [];
  const byMoves = rule === 'moves' && shape.kind !== 'square';
  const reach = shapeSize(shape);
  // by moves a cone may take squares past its straight far edge: the whole circle of its length is looked at
  const corners =
    shape.kind === 'circle' || byMoves
      ? [
          { x: shape.from.x - reach, y: shape.from.y - reach },
          { x: shape.from.x + reach, y: shape.from.y + reach },
        ]
      : shape.kind === 'cone'
        ? coneCorners(shape)
        : squareCorners(shape);
  const x0 = Math.max(Math.floor(Math.min(...corners.map((c) => c.x))), 0);
  const x1 = Math.min(Math.ceil(Math.max(...corners.map((c) => c.x))), width - 1);
  const y0 = Math.max(Math.floor(Math.min(...corners.map((c) => c.y))), 0);
  const y1 = Math.min(Math.ceil(Math.max(...corners.map((c) => c.y))), height - 1);
  const cells: Cell[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const middle = { x: x + 0.5, y: y + 0.5 };
      if (byMoves) {
        if (inMoves(shape, middle, moves)) cells.push({ x, y });
        continue;
      }
      if (rule !== 'half') {
        if (shapeHas(shape, middle)) cells.push({ x, y });
        continue;
      }
      let inside = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) if (shapeHas(shape, { x: x + (sx + 0.5) / 4, y: y + (sy + 0.5) / 4 })) inside++;
      }
      if (inside >= 8) cells.push({ x, y });
    }
  }
  return cells;
}
/** How a shape snaps to the grid */
export interface VttShapeSnap {
  /** the offset key: where the pointer is, off the grid */
  free: boolean;
  origin: VttShapeOrigin;
  /** sizes in whole squares (covering by moves), the direction still as pointed */
  whole: boolean;
}
const middleOf = (at: Cell): Cell => ({ x: Math.floor(at.x) + 0.5, y: Math.floor(at.y) + 0.5 });
const cornerOf = (at: Cell): Cell => ({ x: Math.round(at.x), y: Math.round(at.y) });
/**
 * Where a shape starts and ends for a press at `from` and the pointer at `to` (cells, fractions kept): a grid corner
 * or a cell's middle at each end; a square from a corner, whole cells toward the pointer
 */
export function snapShape(kind: VttShape['kind'], from: Cell, to: Cell, snap: VttShapeSnap): VttShape {
  if (snap.free) return { kind, from, to };
  if (kind === 'square') return snapSquare(from, to, snap.origin);
  const start = snap.origin === 'corner' ? cornerOf(from) : middleOf(from);
  if (!snap.whole || kind === 'line')
    return { kind, from: start, to: snap.origin === 'corner' ? cornerOf(to) : middleOf(to) };
  const dx = to.x - start.x;
  const dy = to.y - start.y;
  const length = Math.hypot(dx, dy);
  // a corner's smallest shape is a square out; a middle's, its own square
  const size = Math.max(Math.round(length), snap.origin === 'corner' ? 1 : 0);
  if (length < EPS) return { kind, from: start, to: { x: start.x + size, y: start.y } };
  return { kind, from: start, to: { x: start.x + (dx / length) * size, y: start.y + (dy / length) * size } };
}
function snapSquare(from: Cell, to: Cell, origin: VttShapeOrigin): VttShape {
  if (origin === 'corner') {
    const corner = cornerOf(from);
    const side = Math.max(Math.round(Math.abs(to.x - corner.x)), Math.round(Math.abs(to.y - corner.y)), 1);
    const sx = to.x >= corner.x ? 1 : -1;
    const sy = to.y >= corner.y ? 1 : -1;
    return { kind: 'square', from: corner, to: { x: corner.x + sx * side, y: corner.y + sy * side } };
  }
  const start = { x: Math.floor(from.x), y: Math.floor(from.y) };
  const end = { x: Math.floor(to.x), y: Math.floor(to.y) };
  // the start cell is the square's first cell: the corner away from the pointer
  const right = end.x >= start.x;
  const down = end.y >= start.y;
  const corner = { x: right ? start.x : start.x + 1, y: down ? start.y : start.y + 1 };
  const side = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) + 1;
  return {
    kind: 'square',
    from: corner,
    to: { x: corner.x + (right ? side : -side), y: corner.y + (down ? side : -side) },
  };
}
