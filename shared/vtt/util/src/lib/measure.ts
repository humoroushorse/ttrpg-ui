import {
  Cell,
  VttMeasure,
  VttMeasureKind,
  VttMeasureSettings,
  VttPoint,
  VttCoverRule,
  VttRoute,
  VttScene,
  VttShape,
  VttShapeOrigin,
  VttSystem,
} from '@ttrpg-ui/shared/vtt/models';
import { formatAmount, lineCells, withTerrain } from './cell-runs';
import { lineRoute } from './grid/gridless';
import { floorCell, VttGridGeometry } from './grid/geometry';
import { pathRoute, routeNote, routeWarnings, VttPathMap } from './path';
import { coneCorners, shapeCells, shapeSize, snapShape, squareCorners, VttShapeMoves } from './shapes';

/** What a measure or a drag's path draws, in scene pixels */
export interface VttMeasureView {
  route: VttRoute;
  /** whole cells */
  highlight: Cell[];
  line: VttPoint[];
  label: string;
  /** each step's cost, on its cell */
  stepLabels: { cell: Cell; text: string }[];
  /** with stops on the way: each leg's length, at the stop it ends at */
  legLabels?: { at: VttPoint; text: string }[];
  /** whole cells a move can't rightly take, lit red with a cross */
  blocked?: Cell[];
  circle?: { center: VttPoint; radius: number };
  /** a closed outline (a cone, a square) */
  polygon?: VttPoint[];
  /** where the label goes when there's no line to end it at */
  labelAt?: VttPoint;
}

/** How shapes snap and which squares they cover: the viewer's settings over the game's defaults */
export interface VttShapeRules {
  origin: VttShapeOrigin;
  cover: VttCoverRule;
  moves: VttShapeMoves;
}

export function shapeRules(settings: Pick<VttMeasureSettings, 'origin' | 'cover'>, system: VttSystem): VttShapeRules {
  const moves = system.shapeMoves;
  return {
    origin: settings.origin ?? system.shapeOrigin ?? 'middle',
    cover: settings.cover ?? system.shapeCover ?? 'center',
    moves: moves ? (across, down) => moves.call(system, across, down) : Math.max,
  };
}

/** What drawing a measure needs to know of the table */
export interface VttMeasureContext {
  scene: VttScene;
  geometry: VttGridGeometry;
  system: VttSystem;
  /** difficult terrain's cells ("x,y") */
  terrain: ReadonlySet<string>;
  rules: VttShapeRules;
}

type ShapeKind = Exclude<VttMeasureKind, 'squares' | 'terrain' | 'path'>;
const SHAPE_OF: Readonly<Record<ShapeKind, VttShape['kind']>> = {
  ruler: 'line',
  circle: 'circle',
  cone: 'cone',
  square: 'square',
};
const SHAPE_WORD: Readonly<Record<ShapeKind, string>> = {
  ruler: '',
  circle: ' radius',
  cone: ' cone',
  square: ' square',
};

const stepped = (kind: VttMeasureKind): kind is 'squares' | 'terrain' | 'path' =>
  kind === 'squares' || kind === 'terrain' || kind === 'path';

/**
 * The measure for a press at `from` and the pointer at `to` (cells, fractions kept): steps go from cell to cell (a
 * gridless scene's points), shapes snap to the grid by `rules` (counted in moves, in whole squares) unless `free`
 * (the offset key) or the scene has none
 */
export function measureOf(
  kind: VttMeasureKind,
  from: Cell,
  to: Cell,
  free: boolean,
  geometry: VttGridGeometry,
  rules: VttShapeRules,
): VttMeasure {
  if (stepped(kind)) return { kind, from: geometry.measureAt(from), to: geometry.measureAt(to) };
  const snap = { free: free || !geometry.snaps, origin: rules.origin, whole: rules.cover === 'moves' };
  const shape = snapShape(SHAPE_OF[kind], from, to, snap);
  return { kind, from: shape.from, to: shape.to };
}

export function sameMeasure(measure: VttMeasure | null, other: VttMeasure | null): boolean {
  if (!measure || !other) return measure === other;
  return (
    measure.kind === other.kind &&
    measure.from.x === other.from.x &&
    measure.from.y === other.from.y &&
    measure.to.x === other.to.x &&
    measure.to.y === other.to.y &&
    measure.size === other.size &&
    measure.warning === other.warning &&
    sameCells(measure.stops ?? [], other.stops ?? [])
  );
}

function sameCells(cells: readonly Cell[], other: readonly Cell[]): boolean {
  return cells.length === other.length && cells.every((cell, i) => cell.x === other[i].x && cell.y === other[i].y);
}

/** The points a measure goes through: its start, its stops, its end */
export function measurePoints(measure: VttMeasure): Cell[] {
  return [measure.from, ...(measure.stops ?? []), measure.to];
}

/**
 * The route through waypoints, priced by the game: highlighted cells, a line between the footprints' middles, what
 * each step costs on its cell, and "30 ft". `size` is the footprint at each end: a token's, or the grid's
 * `measureSize`. `terrain`: difficult terrain costs more; without it every step is a step.
 */
export function routeView(
  ctx: Omit<VttMeasureContext, 'rules'>,
  waypoints: Cell[],
  size: number,
  terrain: boolean,
): VttMeasureView {
  const { scene, geometry } = ctx;
  const plain = geometry.route(waypoints);
  const route = terrain ? withTerrain(plain, ctx.terrain, size) : plain;
  const last = waypoints[waypoints.length - 1];
  // a bigger token highlights where it lands; a measure, every cell on the way
  const highlight = route.kind !== 'steps' ? [] : size > 1 ? geometry.footprint(last, size) : route.cells;
  const line = waypoints.map((w) => geometry.centerOf(scene, w, size));
  const view = priced(ctx, plain, route, line, highlight);
  if (waypoints.length < 3) return view;
  const legLabels = line.slice(1, -1).map((at, i) => {
    const leg = geometry.route([waypoints[i], waypoints[i + 1]]);
    const legDistance = ctx.system.distance(terrain ? withTerrain(leg, ctx.terrain, size) : leg, scene);
    return { at, text: ctx.system.label(legDistance, scene) };
  });
  return { ...view, legLabels };
}

/**
 * A path found around what's in the way (`measure.via`): its squares lit and priced as a route's, the line through
 * them; none found, a line to where it can't go and "No way there"
 */
function pathView(ctx: VttMeasureContext, measure: VttMeasure, via: readonly Cell[]): VttMeasureView {
  const { scene, geometry } = ctx;
  const size = measure.size ?? 1;
  const center = (cell: Cell) => geometry.centerOf(scene, cell, size);
  if (!via.length) {
    const ends = [measure.from, measure.to];
    const route: VttRoute = { kind: 'line', waypoints: ends, length: 0 };
    return { route, highlight: [], line: ends.map(center), label: 'No way there', stepLabels: [] };
  }
  const route = pathRoute(via, size, ctx.terrain);
  const plain = pathRoute(via, size, new Set());
  const last = via[via.length - 1];
  const highlight = size > 1 ? geometry.footprint(last, size) : route.kind === 'steps' ? route.cells : [];
  const view = priced(ctx, plain, route, via.map(center), highlight);
  const stops = measure.stops ?? [];
  if (!stops.length) return view;
  // each leg runs from the last stop to the next one along the squares found
  const legLabels: { at: VttPoint; text: string }[] = [];
  let legFrom = 0;
  for (const stop of stops) {
    const at = via.findIndex((cell, i) => i >= legFrom && cell.x === stop.x && cell.y === stop.y);
    if (at < 0) break;
    const leg = pathRoute(via.slice(legFrom, at + 1), size, ctx.terrain);
    legLabels.push({ at: center(stop), text: ctx.system.label(ctx.system.distance(leg, scene), scene) });
    legFrom = at;
  }
  return { ...view, legLabels };
}

/** What a route costs and each step of it, "30 ft (5 ft difficult)", beside its line and cells */
function priced(
  ctx: Omit<VttMeasureContext, 'rules'>,
  plain: VttRoute,
  route: VttRoute,
  line: VttPoint[],
  highlight: Cell[],
): VttMeasureView {
  const { scene, system } = ctx;
  const distance = system.distance(route, scene);
  const extra = route.kind === 'steps' && route.difficult ? distance - system.distance(plain, scene) : 0;
  const label = system.label(distance, scene);
  // one step says nothing the total doesn't
  const costs = route.kind === 'steps' && route.cells.length > 2 ? (system.stepCosts?.(route, scene) ?? []) : [];
  const stepLabels =
    route.kind === 'steps' ? costs.map((cost, i) => ({ cell: route.cells[i + 1], text: formatAmount(cost) })) : [];
  return {
    route,
    highlight,
    line,
    label: extra > 0 ? `${label} (${system.label(extra, scene)} difficult)` : label,
    stepLabels,
  };
}

/**
 * How a measure draws: steps as a route; a ruler as a line and its length; a circle by its radius, a cone by its
 * length, a square by its side, each with the squares it covers (by `ctx.rules`), its outline, or both (`look`)
 */
export function measureView(
  ctx: VttMeasureContext,
  measure: VttMeasure,
  look: Pick<VttMeasureSettings, 'squares' | 'outline'>,
): VttMeasureView {
  const view = shapeOrRouteView(ctx, measure, look);
  const note = measure.note ? `; ${measure.note}` : '';
  if (!measure.blocked?.length) return note ? { ...view, label: `${view.label}${note}` } : view;
  return { ...view, blocked: measure.blocked, label: `${view.label}; ${measure.warning ?? 'in the way'}${note}` };
}

/**
 * A steps measure with what it runs into (`routeWarnings`): the squares on its way through an enemy's space, and
 * where it ends in anyone's, as the drawer's map says. Other measures are as they were
 */
export function withWarnings(measure: VttMeasure, map: VttPathMap, geometry: VttGridGeometry): VttMeasure {
  if (measure.kind !== 'squares' && measure.kind !== 'terrain') return measure;
  const route = geometry.route(measurePoints(measure));
  if (route.kind !== 'steps') return measure;
  const found = routeWarnings(map, route.cells, 1);
  const note = routeNote(map, route.cells, 1);
  return { ...measure, ...(found ?? {}), ...(note ? { note } : {}) };
}

function shapeOrRouteView(
  ctx: VttMeasureContext,
  measure: VttMeasure,
  look: Pick<VttMeasureSettings, 'squares' | 'outline'>,
): VttMeasureView {
  const { scene, geometry, system } = ctx;
  const { kind } = measure;
  if (kind === 'path' && measure.via) return pathView(ctx, measure, measure.via);
  if (stepped(kind)) return routeView(ctx, measurePoints(measure), geometry.measureSize, kind !== 'squares');
  if (kind === 'ruler') return rulerView(ctx, measurePoints(measure));
  const shape: VttShape = { kind: SHAPE_OF[kind], from: measure.from, to: measure.to };
  const size = shapeSize(shape);
  const route: VttRoute = { kind: 'line', waypoints: [shape.from, shape.to], length: size };
  const label = `${system.label(system.distance(route, scene), scene)}${SHAPE_WORD[kind]}`;
  const at = (point: Cell) => geometry.centerOf(scene, point, 0);
  const view: VttMeasureView = { route, highlight: [], line: [], label, stepLabels: [] };
  if (shape.kind === 'line') return { ...view, line: [at(shape.from), at(shape.to)] };
  if (look.squares) {
    view.highlight = shapeCells(shape, ctx.rules.cover, scene.widthCells, scene.heightCells, ctx.rules.moves);
  }
  if (shape.kind === 'circle') {
    // the radius drawn either way: it's what the label measures
    view.line = [at(shape.from), at(shape.to)];
    if (look.outline) view.circle = { center: at(shape.from), radius: size * scene.cellPx };
    return view;
  }
  view.labelAt = at(shape.to);
  if (look.outline) view.polygon = (shape.kind === 'cone' ? coneCorners(shape) : squareCorners(shape)).map(at);
  return view;
}

/** A straight line through its points, its whole length at the end and each leg's at its stop, to two decimals */
function rulerView(ctx: VttMeasureContext, points: Cell[]): VttMeasureView {
  const { scene, geometry, system } = ctx;
  const route = lineRoute(points);
  const at = (point: Cell) => geometry.centerOf(scene, point, 0);
  const line = points.map(at);
  const legLabels = points.slice(1, -1).map((stop, i) => ({
    at: line[i + 1],
    text: system.label(system.distance(lineRoute([points[i], stop]), scene), scene),
  }));
  const view = {
    route,
    highlight: [],
    line,
    label: system.label(system.distance(route, scene), scene),
    stepLabels: [],
  };
  return legLabels.length ? { ...view, legLabels } : view;
}

/**
 * A shape drawn onto the grid from `from` to `to` (cells, fractions kept), snapped and covered by `rules` as a
 * measure's is, kept to the scene: a line covers the cells it crosses, the others theirs by the cover rule
 */
export function drawnShape(
  kind: VttShape['kind'],
  from: Cell,
  to: Cell,
  free: boolean,
  geometry: VttGridGeometry,
  rules: VttShapeRules,
  scene: Pick<VttScene, 'widthCells' | 'heightCells'>,
): { shape: VttShape; cells: Cell[] } {
  const snap = { free: free || !geometry.snaps, origin: rules.origin, whole: rules.cover === 'moves' };
  const shape = snapShape(kind, from, to, snap);
  const onScene = (cell: Cell) => cell.x >= 0 && cell.y >= 0 && cell.x < scene.widthCells && cell.y < scene.heightCells;
  const cells =
    kind === 'line'
      ? lineCells(floorCell(from), floorCell(to)).filter(onScene)
      : shapeCells(shape, rules.cover, scene.widthCells, scene.heightCells, rules.moves);
  return { shape, cells };
}
