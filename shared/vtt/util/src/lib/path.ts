import { Cell, VttMeasure, VttRoute, VttScene, VttSystem, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { cellId } from './cell-runs';
import { rectFootprint } from './grid/geometry';

/** What finding a path needs of the scene: its size, the mover's footprint, and what each square is to it */
export interface VttPathMap {
  width: number;
  height: number;
  /** the footprint, in whole cells */
  size: number;
  /** difficult terrain's cells ("x,y") */
  terrain: ReadonlySet<string>;
  /** cells the footprint can't enter */
  blocked: ReadonlySet<string>;
  /** cells it can cross but not stop on */
  occupied: ReadonlySet<string>;
  /** whose space a blocked or occupied cell is, to say what's in the way */
  holders: ReadonlyMap<string, VttToken>;
  /** with learning notes on: why the creature in a cell may be crossed by the rules' exception */
  notes: ReadonlyMap<string, string>;
  /** in squares */
  stepCost(step: { diagonal: boolean; difficult: boolean }): number;
}

const defaultStepCost = (step: { difficult: boolean }) => (step.difficult ? 2 : 1);

/**
 * The path map for `mover` (null: a path from an empty square) on a scene: each other token on it blocks, can be
 * crossed but not stopped on, or is open, as the game says (`VttSystem.passage`). `explain`: note why a creature the
 * rules let it pass may be crossed (`VttSystem.passageNote`)
 */
export function pathMap(
  scene: VttScene,
  tokens: Iterable<VttToken>,
  mover: VttToken | null,
  system: VttSystem,
  terrain: ReadonlySet<string>,
  explain = false,
): VttPathMap {
  const blocked = new Set<string>();
  const occupied = new Set<string>();
  const holders = new Map<string, VttToken>();
  const notes = new Map<string, string>();
  for (const token of tokens) {
    if (token.sceneId !== scene.id || token.id === mover?.id) continue;
    const passage = system.passage?.(mover, token) ?? 'through';
    if (passage === 'open') continue;
    const into = passage === 'blocked' ? blocked : occupied;
    const note = explain && passage === 'through' ? (system.passageNote?.(mover, token) ?? null) : null;
    for (const cell of rectFootprint(token.cell, token.sizeCells)) {
      const key = cellId(cell.x, cell.y);
      into.add(key);
      holders.set(key, token);
      if (note) notes.set(key, note);
    }
  }
  const stepCost = system.stepCost;
  return {
    width: scene.widthCells,
    height: scene.heightCells,
    size: mover ? Math.max(Math.ceil(mover.sizeCells), 1) : 1,
    terrain,
    blocked,
    occupied,
    holders,
    notes,
    stepCost: stepCost ? (step) => stepCost.call(system, step) : defaultStepCost,
  };
}

/** At most this many squares are looked at: a way that needs more is "no way there" */
const MAX_VISITS = 250_000;
const NEIGHBOURS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

// a hair more for a diagonal, so of paths that cost the same the one nearest a straight line wins
const DIAGONAL_TIE = Math.SQRT2 * 1e-3;
const STRAIGHT_TIE = 1e-3;

/** What a footprint's top-left at each cell is to the mover: off the scene or blocked, difficult, a stop or not */
interface Spots {
  closed: Uint8Array;
  difficult: Uint8Array;
  noStop: Uint8Array;
}

const spotsCache = new WeakMap<VttPathMap, Spots>();
function spotsOf(map: VttPathMap): Spots {
  const cached = spotsCache.get(map);
  if (cached) return cached;
  const { width, height, size } = map;
  const spots: Spots = {
    closed: new Uint8Array(width * height),
    difficult: new Uint8Array(width * height),
    noStop: new Uint8Array(width * height),
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + size > width || y + size > height) {
        spots.closed[i] = 1;
        continue;
      }
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const key = cellId(x + dx, y + dy);
          if (map.blocked.has(key)) spots.closed[i] = 1;
          if (map.terrain.has(key)) spots.difficult[i] = 1;
          if (map.occupied.has(key)) spots.noStop[i] = 1;
        }
      }
    }
  }
  spotsCache.set(map, spots);
  return spots;
}

/** A min-heap of cell indexes by their estimate */
class Frontier {
  private readonly items: number[] = [];
  private readonly keys: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: number, key: number): void {
    const { items, keys } = this;
    let i = items.length;
    items.push(item);
    keys.push(key);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= key) break;
      items[i] = items[parent];
      keys[i] = keys[parent];
      i = parent;
    }
    items[i] = item;
    keys[i] = key;
  }
  pop(): number {
    const { items, keys } = this;
    const top = items[0];
    const lastItem = items.pop()!;
    const lastKey = keys.pop()!;
    if (items.length) {
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        if (left >= items.length) break;
        const right = left + 1;
        const child = right < items.length && keys[right] < keys[left] ? right : left;
        if (keys[child] >= lastKey) break;
        items[i] = items[child];
        keys[i] = keys[child];
        i = child;
      }
      items[i] = lastItem;
      keys[i] = lastKey;
    }
    return top;
  }
}

/**
 * The cheapest way for the footprint's top-left from `from` to `to` (whole cells), both included: never into a
 * blocked square, and never ending where it can't stop unless it's only a stop on the way (`ends` false). Empty when
 * there's none (or it's too far to look)
 */
export function findPath(map: VttPathMap, from: Cell, to: Cell, ends = true): Cell[] {
  const { width, height } = map;
  const inside = (cell: Cell) => cell.x >= 0 && cell.y >= 0 && cell.x < width && cell.y < height;
  if (!inside(from) || !inside(to)) return [];
  const spots = spotsOf(map);
  const goal = to.y * width + to.x;
  if (spots.closed[goal] || (ends && spots.noStop[goal])) return [];
  const start = from.y * width + from.x;
  if (start === goal) return [{ ...from }];
  const cheapest = Math.min(
    map.stepCost({ diagonal: false, difficult: false }),
    map.stepCost({ diagonal: true, difficult: false }),
  );
  const estimate = (i: number) =>
    Math.max(Math.abs((i % width) - to.x), Math.abs(Math.floor(i / width) - to.y)) * cheapest;
  const cost = new Float64Array(width * height).fill(Infinity);
  const cameFrom = new Int32Array(width * height).fill(-1);
  const done = new Uint8Array(width * height);
  const frontier = new Frontier();
  cost[start] = 0;
  frontier.push(start, estimate(start));
  let visits = 0;
  while (frontier.size && visits < MAX_VISITS) {
    const at = frontier.pop();
    if (done[at]) continue;
    if (at === goal) break;
    done[at] = 1;
    visits++;
    const x = at % width;
    const y = Math.floor(at / width);
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (done[next] || spots.closed[next]) continue;
      const diagonal = dx !== 0 && dy !== 0;
      const step =
        map.stepCost({ diagonal, difficult: spots.difficult[next] === 1 }) + (diagonal ? DIAGONAL_TIE : STRAIGHT_TIE);
      const total = cost[at] + step;
      if (total >= cost[next]) continue;
      cost[next] = total;
      cameFrom[next] = at;
      frontier.push(next, total + estimate(next));
    }
  }
  if (cameFrom[goal] === -1) return [];
  const path: Cell[] = [];
  for (let i = goal; i !== -1; i = cameFrom[i]) path.push({ x: i % width, y: Math.floor(i / width) });
  return path.reverse();
}

/** A path's squares as a route the game prices: a step is difficult when any of the footprint lands on terrain */
export function pathRoute(via: readonly Cell[], size: number, terrain: ReadonlySet<string>): VttRoute {
  let straight = 0;
  let diagonal = 0;
  const onDifficult: boolean[] = [];
  for (let i = 1; i < via.length; i++) {
    if (via[i].x !== via[i - 1].x && via[i].y !== via[i - 1].y) diagonal++;
    else straight++;
    onDifficult.push(rectFootprint(via[i], size).some((cell) => terrain.has(cellId(cell.x, cell.y))));
  }
  const difficult = onDifficult.filter(Boolean).length;
  const cells = via.map((cell) => ({ ...cell }));
  return difficult
    ? { kind: 'steps', cells, straight, diagonal, difficult, onDifficult }
    : { kind: 'steps', cells, straight, diagonal };
}

/** Where a path starts for a press at `from`: the pressed token's top-left, or the pressed square */
export function pathStart(from: Cell, mover: VttToken | null): Cell {
  return mover ? { x: Math.round(mover.cell.x), y: Math.round(mover.cell.y) } : floor(from);
}

/** Where the footprint's top-left goes with the pointer at `at`, held as it was grabbed at `from`, kept on the map */
export function pathEnd(map: VttPathMap, from: Cell, at: Cell, mover: VttToken | null): Cell {
  const start = pathStart(from, mover);
  const grab = { x: Math.floor(from.x) - start.x, y: Math.floor(from.y) - start.y };
  return {
    x: Math.min(Math.max(Math.floor(at.x) - grab.x, 0), Math.max(map.width - map.size, 0)),
    y: Math.min(Math.max(Math.floor(at.y) - grab.y, 0), Math.max(map.height - map.size, 0)),
  };
}

/**
 * A path measure for a press at `from` and the pointer at `to` (cells, fractions kept), through `stops` (as
 * `pathEnd` gave them): a token pressed on moves its footprint as it was grabbed, an empty square a square's worth.
 * One leg with no way makes the whole of it no way
 */
export function pathMeasure(
  map: VttPathMap,
  from: Cell,
  to: Cell,
  mover: VttToken | null,
  stops: readonly Cell[] = [],
): VttMeasure {
  const start = pathStart(from, mover);
  const end = pathEnd(map, from, to, mover);
  const points = [start, ...stops, end];
  let via: Cell[] = [start];
  for (let i = 1; i < points.length; i++) {
    const leg = findPath(map, points[i - 1], points[i], i === points.length - 1);
    if (!leg.length) {
      via = [];
      break;
    }
    via = via.concat(leg.slice(1));
  }
  let measure: VttMeasure = { kind: 'path', from: start, to: end, via, size: map.size };
  const note = via.length ? routeNote(map, via, map.size) : null;
  if (note) measure = { ...measure, note };
  return stops.length ? { ...measure, stops: stops.map((stop) => ({ ...stop })) } : measure;
}

const floor = (cell: Cell): Cell => ({ x: Math.floor(cell.x), y: Math.floor(cell.y) });

/** What a move along `positions` (the footprint's top-left at each step, the start first) runs into */
export interface VttRouteWarnings {
  /** the cells lit red: through an enemy's space, or where it ends in anyone's */
  blocked: Cell[];
  /** "through Goblin #2; ends on Mira" */
  warning: string;
}

/**
 * Where a move the straight way breaks the rules (through an enemy's space, ending in anyone's), for the map to light
 * up; null when it doesn't. The start isn't counted: the mover is already there
 */
export function routeWarnings(map: VttPathMap, positions: readonly Cell[], size: number): VttRouteWarnings | null {
  const blocked = new Map<string, Cell>();
  const through = new Set<VttToken>();
  const endsOn = new Set<VttToken>();
  positions.slice(1).forEach((position, i) => {
    const last = i === positions.length - 2;
    for (const cell of rectFootprint(position, size)) {
      const key = cellId(cell.x, cell.y);
      const holder = map.holders.get(key);
      if (!holder) continue;
      if (map.blocked.has(key)) through.add(holder);
      else if (!last || !map.occupied.has(key)) continue;
      if (last) endsOn.add(holder);
      blocked.set(key, cell);
    }
  });
  if (!blocked.size) return null;
  const names = (tokens: Set<VttToken>) => [...tokens].map((token) => token.name || 'a creature').join(', ');
  // ending in an enemy's space says so once, as the end
  for (const token of endsOn) through.delete(token);
  const parts = [through.size ? `through ${names(through)}` : '', endsOn.size ? `ends on ${names(endsOn)}` : ''];
  return { blocked: [...blocked.values()], warning: parts.filter(Boolean).join('; ') };
}

/**
 * The learning note for a move along `positions` (the footprint's top-left at each step, the start first): each
 * creature it passes by the rules' exception, and why ("past Ogre: two sizes bigger"); null when none
 */
export function routeNote(map: VttPathMap, positions: readonly Cell[], size: number): string | null {
  if (!map.notes.size) return null;
  const passed = new Map<VttToken, string>();
  for (const position of positions.slice(1)) {
    for (const cell of rectFootprint(position, size)) {
      const key = cellId(cell.x, cell.y);
      const note = map.notes.get(key);
      const holder = map.holders.get(key);
      if (note && holder && !passed.has(holder)) passed.set(holder, note);
    }
  }
  if (!passed.size) return null;
  return [...passed].map(([token, note]) => `past ${token.name || 'a creature'}: ${note}`).join('; ');
}
