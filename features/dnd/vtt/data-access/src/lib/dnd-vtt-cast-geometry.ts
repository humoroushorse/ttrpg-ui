import { Cell, VttScene, VttShape } from '@ttrpg-ui/shared/vtt/models';
import { shapeCells, VttShapeRules } from '@ttrpg-ui/shared/vtt/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Option = DndVttModels.Casts.DndCastOption;

/** A caster's footprint, in cells: its top-left and its side */
export interface DndCastFootprint {
  x: number;
  y: number;
  sizeCells: number;
}

/** What a cast covers: the shape drawn (a line's is its middle), its cells, and where it starts and points */
export interface DndCastGhost {
  shape: VttShape;
  cells: Cell[];
  origin: Cell;
  toward: Cell | null;
}

const EPS = 1e-9;
const ROUND = new Set(['sphere', 'emanation', 'cylinder', 'hemisphere', 'circle']);

/** How a spell's shape is drawn on the grid */
export function drawnKind(shape: string): VttShape['kind'] {
  if (ROUND.has(shape)) return 'circle';
  if (shape === 'cube' || shape === 'square') return 'square';
  return shape === 'cone' ? 'cone' : 'line';
}

/** Cones, lines and walls point somewhere; the rest only sit somewhere */
export const pointed = (option: Option) => drawnKind(option.shape) === 'cone' || drawnKind(option.shape) === 'line';

/** Whether it starts on its caster: an emanation around it, a cone or line from its edge */
export const fromCaster = (option: Option, caster: DndCastFootprint | null) =>
  !!caster && (option.origin === 'self' || option.shape === 'emanation');

const corner = (at: Cell): Cell => ({ x: Math.round(at.x), y: Math.round(at.y) });
/** where a shape starts for the pointer at `at`: a grid corner, or a square's middle (the viewer's measure settings) */
export const castOrigin = (at: Cell, rules: Pick<VttShapeRules, 'origin'>): Cell =>
  rules.origin === 'corner' ? corner(at) : { x: Math.floor(at.x) + 0.5, y: Math.floor(at.y) + 0.5 };

/** A pointed shape's aim when it doesn't start on its caster: where it starts (null: at the pointer) and its angle */
export interface DndCastAim {
  origin: Cell | null;
  /** radians from pointing right, clockwise (the grid's y runs down) */
  angle: number;
}
const middleOf = (caster: DndCastFootprint): Cell => ({
  x: caster.x + caster.sizeCells / 2,
  y: caster.y + caster.sizeCells / 2,
});

/** where a ray from the footprint's middle toward `to` leaves it */
function edgeToward(caster: DndCastFootprint, to: Cell): Cell {
  const middle = middleOf(caster);
  const dx = to.x - middle.x;
  const dy = to.y - middle.y;
  const most = Math.max(Math.abs(dx), Math.abs(dy));
  if (most < EPS) return middle;
  const reach = caster.sizeCells / 2 / most;
  return { x: middle.x + dx * reach, y: middle.y + dy * reach };
}

/** the cells whose middle is within half a width of the segment from `from` to `to` */
function bandCells(from: Cell, to: Cell, width: number, scene: Pick<VttScene, 'widthCells' | 'heightCells'>): Cell[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < EPS) return [];
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const half = width / 2;
  const xs = [from.x, to.x];
  const ys = [from.y, to.y];
  const x0 = Math.max(Math.floor(Math.min(...xs) - half), 0);
  const x1 = Math.min(Math.ceil(Math.max(...xs) + half), scene.widthCells - 1);
  const y0 = Math.max(Math.floor(Math.min(...ys) - half), 0);
  const y1 = Math.min(Math.ceil(Math.max(...ys) + half), scene.heightCells - 1);
  const cells: Cell[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - from.x;
      const dy = y + 0.5 - from.y;
      const along = dx * ux + dy * uy;
      if (along < -EPS || along > length + EPS) continue;
      if (Math.abs(dx * uy - dy * ux) <= half + EPS) cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * A cast's shape and cells with the pointer at `at` (cells, fractions kept). A pointed shape that doesn't start on its
 * caster starts at `aim.origin` (or the pointer) and points along `aim.angle`. Sizes in feet.
 */
export function castGhost(
  option: Option,
  sizeFeet: number,
  at: Cell,
  caster: DndCastFootprint | null,
  aim: DndCastAim,
  scene: Pick<VttScene, 'widthCells' | 'heightCells' | 'gridDistance'>,
  rules: VttShapeRules,
): DndCastGhost {
  const kind = drawnKind(option.shape);
  const size = sizeFeet / scene.gridDistance;
  const onCaster = fromCaster(option, caster);
  let origin: Cell;
  let toward: Cell | null = null;
  let reach = size;
  if (kind === 'circle') {
    // an emanation reaches its size past the caster's space
    origin = onCaster && caster ? middleOf(caster) : castOrigin(at, rules);
    if (onCaster && caster && option.shape === 'emanation') reach = size + caster.sizeCells / 2;
  } else if (kind === 'square') {
    const start = corner({ x: at.x - size / 2, y: at.y - size / 2 });
    origin = onCaster && caster ? edgeToward(caster, at) : start;
    if (onCaster && caster) origin = corner(origin);
    toward = { x: origin.x + size, y: origin.y + size };
  } else {
    origin = onCaster && caster ? edgeToward(caster, at) : (aim.origin ?? castOrigin(at, rules));
    toward = onCaster ? at : { x: origin.x + Math.cos(aim.angle), y: origin.y + Math.sin(aim.angle) };
  }
  const point = toward ?? { x: origin.x + 1, y: origin.y };
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const length = Math.hypot(dx, dy) || 1;
  const end =
    kind === 'square'
      ? { x: origin.x + Math.sign(dx || 1) * size, y: origin.y + Math.sign(dy || 1) * size }
      : { x: origin.x + (dx / length) * reach, y: origin.y + (dy / length) * reach };
  const shape: VttShape = { kind, from: origin, to: kind === 'circle' ? { x: origin.x + reach, y: origin.y } : end };
  const width = (option.widthFeet ?? scene.gridDistance) / scene.gridDistance;
  const cells =
    kind === 'line'
      ? bandCells(origin, end, Math.max(width, 1), scene)
      : shapeCells(shape, rules.cover, scene.widthCells, scene.heightCells, rules.moves);
  return { shape, cells, origin, toward: kind === 'circle' ? null : end };
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** "north-east" on the eight grid directions, "30°" (clockwise from north) between them */
export function bearingOf(angle: number): string {
  const degrees = Math.round(((((angle * 180) / Math.PI + 90) % 360) + 360) % 360) % 360;
  return degrees % 45 === 0 ? COMPASS[degrees / 45] : `${degrees}°`;
}

/** How far a point is from the caster's space, in feet (0 inside it), diagonals counting as straight (5-5-5) */
export function distanceFeet(caster: DndCastFootprint, at: Cell, gridDistance: number): number {
  const dx = Math.max(caster.x - at.x, 0, at.x - (caster.x + caster.sizeCells));
  const dy = Math.max(caster.y - at.y, 0, at.y - (caster.y + caster.sizeCells));
  return Math.ceil(Math.max(dx, dy) - EPS) * gridDistance;
}
