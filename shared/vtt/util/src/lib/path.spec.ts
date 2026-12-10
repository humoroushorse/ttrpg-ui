import { Cell, VttScene, VttSystem, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { cellId } from './cell-runs';
import { findPath, pathMap, pathMeasure, pathRoute, routeNote, routeWarnings, VttPathMap } from './path';

const scene = {
  id: 'scene',
  widthCells: 10,
  heightCells: 10,
} as VttScene;

/** a 10 × 10 map, nothing in the way unless given */
function open(overrides: Partial<VttPathMap> = {}): VttPathMap {
  return {
    width: 10,
    height: 10,
    size: 1,
    terrain: new Set(),
    blocked: new Set(),
    occupied: new Set(),
    holders: new Map(),
    notes: new Map(),
    stepCost: (step) => (step.difficult ? 2 : 1),
    ...overrides,
  };
}

const cells = (...list: [number, number][]) => new Set(list.map(([x, y]) => cellId(x, y)));
const column = (x: number, from: number, to: number) =>
  cells(...Array.from({ length: to - from + 1 }, (_, i): [number, number] => [x, from + i]));
const cost = (map: VttPathMap, path: Cell[]) =>
  path.slice(1).reduce(
    (sum, cell, i) =>
      sum +
      map.stepCost({
        diagonal: cell.x !== path[i].x && cell.y !== path[i].y,
        difficult: map.terrain.has(cellId(cell.x, cell.y)),
      }),
    0,
  );

function token(id: string, cell: Cell, side: 'ally' | 'foe', sizeCells = 1): VttToken<{ side: string }> {
  return {
    id,
    sceneId: 'scene',
    name: id,
    imageUrl: null,
    cell,
    sizeCells,
    layer: 'tokens',
    canMove: true,
    data: { side },
  };
}

// foes block each other, allies are crossed; nobody on the path counts as an ally
const system = {
  distance: () => 0,
  label: () => '',
  look: () => {
    throw new Error('not drawn here');
  },
  passage: (mover: VttToken<{ side: string }> | null, other: VttToken<{ side: string }>) =>
    (mover?.data.side ?? 'ally') === other.data.side ? 'through' : 'blocked',
} as unknown as VttSystem;

describe('path', () => {
  it('goes straight when nothing is in the way', () => {
    const path = findPath(open(), { x: 0, y: 0 }, { x: 4, y: 0 });
    expect(path).toHaveLength(5);
    expect(path.every((cell) => cell.y === 0)).toBe(true);
  });

  it('goes round difficult terrain when that costs less', () => {
    const map = open({ terrain: column(2, 0, 2) });
    const path = findPath(map, { x: 0, y: 1 }, { x: 4, y: 1 });
    expect(path.some((cell) => map.terrain.has(cellId(cell.x, cell.y)))).toBe(false);
    expect(cost(map, path)).toBe(4);
  });

  it('crosses difficult terrain when there is no cheaper way', () => {
    const map = open({ terrain: column(2, 0, 9) });
    const path = findPath(map, { x: 0, y: 4 }, { x: 4, y: 4 });
    expect(path.filter((cell) => map.terrain.has(cellId(cell.x, cell.y)))).toHaveLength(1);
    expect(cost(map, path)).toBe(5);
    const route = pathRoute(path, 1, map.terrain);
    expect(route).toMatchObject({ kind: 'steps', difficult: 1 });
  });

  it('goes round a foe, crosses an ally, and never ends on either', () => {
    const mover = token('mover', { x: 0, y: 4 }, 'ally');
    const tokens = [mover, token('goblin', { x: 2, y: 4 }, 'foe'), token('friend', { x: 2, y: 3 }, 'ally')];
    const map = pathMap(scene, tokens, mover, system, new Set());
    expect(map.blocked).toEqual(cells([2, 4]));
    expect(map.occupied).toEqual(cells([2, 3]));
    const path = findPath(map, { x: 0, y: 4 }, { x: 4, y: 4 });
    expect(path).not.toContainEqual({ x: 2, y: 4 });
    expect(findPath(map, { x: 0, y: 4 }, { x: 2, y: 3 })).toEqual([]);
    expect(findPath(map, { x: 0, y: 4 }, { x: 2, y: 4 })).toEqual([]);
  });

  it('says there is no way when the target is walled in', () => {
    const ring = cells([4, 4], [5, 4], [6, 4], [4, 5], [6, 5], [4, 6], [5, 6], [6, 6]);
    expect(findPath(open({ blocked: ring }), { x: 0, y: 0 }, { x: 5, y: 5 })).toEqual([]);
  });

  it('moves a big footprint as it was grabbed, clear of what blocks it', () => {
    const ogre = token('ogre', { x: 0, y: 0 }, 'ally', 2);
    const map = pathMap(scene, [ogre, token('goblin', { x: 3, y: 1 }, 'foe')], ogre, system, new Set());
    expect(map.size).toBe(2);
    // grabbed by its lower-right square, let go over (6.5, 1.5): its top-left goes to (5, 0)
    const measure = pathMeasure(map, { x: 1.5, y: 1.5 }, { x: 6.5, y: 1.5 }, ogre);
    expect(measure.from).toEqual({ x: 0, y: 0 });
    expect(measure.to).toEqual({ x: 5, y: 0 });
    const touchesGoblin = (cell: Cell) => cell.x <= 3 && cell.x + 1 >= 3 && cell.y <= 1 && cell.y + 1 >= 1;
    expect(measure.via?.length).toBeGreaterThan(0);
    expect(measure.via?.some(touchesGoblin)).toBe(false);
  });

  it('goes through stops, which may be on an ally though the end may not', () => {
    const mover = token('mover', { x: 0, y: 0 }, 'ally');
    const map = pathMap(scene, [mover, token('friend', { x: 3, y: 0 }, 'ally')], mover, system, new Set());
    const measure = pathMeasure(map, { x: 0.5, y: 0.5 }, { x: 3.5, y: 3.5 }, mover, [{ x: 3, y: 0 }]);
    expect(measure.stops).toEqual([{ x: 3, y: 0 }]);
    expect(measure.via).toContainEqual({ x: 3, y: 0 });
    expect(measure.via?.at(-1)).toEqual({ x: 3, y: 3 });
    // three squares to the stop, three down from it
    expect(measure.via).toHaveLength(7);
    expect(pathMeasure(map, { x: 0.5, y: 0.5 }, { x: 3.5, y: 0.5 }, mover).via).toEqual([]);
  });

  it("warns of a straight move through a foe's space and ending in anyone's, without refusing it", () => {
    const mover = token('mover', { x: 0, y: 0 }, 'ally');
    const goblin = token('Goblin #2', { x: 2, y: 0 }, 'foe');
    const mira = token('Mira', { x: 4, y: 0 }, 'ally');
    const map = pathMap(scene, [mover, goblin, mira], mover, system, new Set());
    const line = (to: number) => Array.from({ length: to + 1 }, (_, x) => ({ x, y: 0 }));
    expect(routeWarnings(map, line(4), 1)).toEqual({
      blocked: [
        { x: 2, y: 0 },
        { x: 4, y: 0 },
      ],
      warning: 'through Goblin #2; ends on Mira',
    });
    // crossing an ally is fine; ending in a foe's space says so once
    expect(routeWarnings(map, line(5), 1)?.warning).toBe('through Goblin #2');
    expect(routeWarnings(map, line(2), 1)?.warning).toBe('ends on Goblin #2');
    expect(routeWarnings(map, line(1), 1)).toBeNull();
  });

  it('notes why a move may pass a creature the rules let it, when asked', () => {
    const mover = token('mover', { x: 0, y: 0 }, 'ally');
    const ogre = token('Ogre', { x: 2, y: 0 }, 'foe');
    // this game lets anyone past a foe, and says why
    const lenient = {
      ...system,
      passage: () => 'through',
      passageNote: () => 'two sizes bigger',
    } as unknown as VttSystem;
    const line = Array.from({ length: 5 }, (_, x) => ({ x, y: 0 }));
    const explained = pathMap(scene, [mover, ogre], mover, lenient, new Set(), true);
    expect(routeNote(explained, line, 1)).toBe('past Ogre: two sizes bigger');
    expect(pathMeasure(explained, { x: 0.5, y: 0.5 }, { x: 4.5, y: 0.5 }, mover).note).toBe(
      'past Ogre: two sizes bigger',
    );
    // off: no notes
    expect(routeNote(pathMap(scene, [mover, ogre], mover, lenient, new Set()), line, 1)).toBeNull();
  });
});
