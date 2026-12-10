import { VttScene, VttSystem, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { cellId } from './cell-runs';
import { gridlessGrid } from './grid/gridless';
import { squareGrid } from './grid/square';
import {
  drawnShape,
  measureOf,
  measureView,
  routeView,
  sameMeasure,
  shapeRules,
  VttMeasureContext,
  withWarnings,
} from './measure';
import { VttPathMap } from './path';
const scene: VttScene = {
  id: 'scene',
  name: 'Scene',
  background: [],
  gridType: 'square',
  widthCells: 20,
  heightCells: 20,
  cellPx: 50,
  gridOffset: { x: 0, y: 0 },
  gridDistance: 5,
  gridUnits: 'ft',
  gridColor: '#000000',
  gridOpacity: 1,
};
// 5-5-5, twice onto difficult terrain, two decimals
const system: VttSystem = {
  distance: (route, s) =>
    (route.kind === 'steps' ? route.straight + route.diagonal + (route.difficult ?? 0) : route.length) * s.gridDistance,
  label: (distance, s) => `${Math.round(distance * 100) / 100} ${s.gridUnits}`,
  stepCosts: (route, s) =>
    route.kind === 'steps' ? route.cells.slice(1).map((_, i) => s.gridDistance * (route.onDifficult?.[i] ? 2 : 1)) : [],
  look: () => {
    throw new Error('not drawn here');
  },
};
const rules = shapeRules({ origin: null, cover: null }, system);
const ctx: VttMeasureContext = { scene, geometry: squareGrid, system, terrain: new Set([cellId(3, 0)]), rules };
const look = { squares: false, outline: true };
describe('measure', () => {
  it('steps from cell to cell, and snaps shapes to cell middles unless free', () => {
    expect(measureOf('squares', { x: 1.7, y: 0.2 }, { x: 4.1, y: 0.9 }, true, squareGrid, rules)).toEqual({
      kind: 'squares',
      from: { x: 1, y: 0 },
      to: { x: 4, y: 0 },
    });
    expect(measureOf('ruler', { x: 1.7, y: 0.2 }, { x: 4.1, y: 0.9 }, false, squareGrid, rules).from).toEqual({
      x: 1.5,
      y: 0.5,
    });
    expect(measureOf('ruler', { x: 1.7, y: 0.2 }, { x: 4.1, y: 0.9 }, true, squareGrid, rules).from).toEqual({
      x: 1.7,
      y: 0.2,
    });
    // no grid, nothing to snap to
    expect(measureOf('circle', { x: 1.7, y: 0.2 }, { x: 4.1, y: 0.9 }, false, gridlessGrid, rules).from).toEqual({
      x: 1.7,
      y: 0.2,
    });
  });
  it('labels each step with its cost, difficult terrain twice', () => {
    const plain = measureView(ctx, { kind: 'squares', from: { x: 0, y: 0 }, to: { x: 3, y: 0 } }, look);
    expect(plain.stepLabels.map((s) => s.text)).toEqual(['5', '5', '5']);
    expect(plain.label).toBe('15 ft');
    const terrain = measureView(ctx, { kind: 'terrain', from: { x: 0, y: 0 }, to: { x: 3, y: 0 } }, look);
    expect(terrain.stepLabels.map((s) => s.text)).toEqual(['5', '5', '10']);
    expect(terrain.label).toBe('20 ft (5 ft difficult)');
  });
  it('rules a straight line to two decimals', () => {
    const view = measureView(ctx, { kind: 'ruler', from: { x: 0, y: 0 }, to: { x: 3, y: 1.2 } }, look);
    expect(view.label).toBe('16.16 ft');
    expect(view.line).toEqual([
      { x: 0, y: 0 },
      { x: 150, y: 60 },
    ]);
    expect(view.highlight).toEqual([]);
  });
  it('draws a shape as its outline or the squares it covers', () => {
    const circle = { kind: 'circle' as const, from: { x: 5.5, y: 5.5 }, to: { x: 7.5, y: 5.5 } };
    const exact = measureView(ctx, circle, look);
    expect(exact.label).toBe('10 ft radius');
    expect(exact.circle).toEqual({ center: { x: 275, y: 275 }, radius: 100 });
    expect(exact.highlight).toEqual([]);
    const squares = measureView(ctx, circle, { squares: true, outline: false });
    expect(squares.circle).toBeUndefined();
    expect(squares.highlight).toContainEqual({ x: 5, y: 5 });
    expect(squares.highlight).toContainEqual({ x: 7, y: 5 });
    const square = measureView(
      ctx,
      measureOf('square', { x: 2.5, y: 2.5 }, { x: 4.5, y: 3.5 }, false, squareGrid, rules),
      look,
    );
    expect(square.label).toBe('15 ft square');
    expect(square.polygon).toHaveLength(4);
    expect(square.labelAt).toEqual({ x: 250, y: 250 });
  });
  it('tells measures apart by what they cover', () => {
    const measure = { kind: 'cone' as const, from: { x: 1, y: 1 }, to: { x: 2, y: 1 } };
    expect(sameMeasure(measure, { ...measure, to: { x: 2, y: 1 } })).toBe(true);
    expect(sameMeasure(measure, { ...measure, kind: 'circle' })).toBe(false);
    expect(sameMeasure(null, null)).toBe(true);
    expect(sameMeasure(measure, null)).toBe(false);
  });
  it("takes the game's rules unless the viewer picks, and shows squares and outline together", () => {
    const dnd: VttSystem = {
      ...system,
      shapeOrigin: 'corner',
      shapeCover: 'moves',
      shapeMoves: (across, down) => Math.max(across, down) + Math.floor(Math.min(across, down) / 2),
    };
    expect(shapeRules({ origin: null, cover: null }, dnd)).toMatchObject({ origin: 'corner', cover: 'moves' });
    expect(shapeRules({ origin: 'middle', cover: 'half' }, dnd)).toMatchObject({ origin: 'middle', cover: 'half' });
    const byMoves = { ...ctx, rules: shapeRules({ origin: null, cover: null }, dnd) };
    const circle = measureOf('circle', { x: 5.2, y: 5.3 }, { x: 7.4, y: 5.1 }, false, squareGrid, byMoves.rules);
    expect(circle.from).toEqual({ x: 5, y: 5 });
    const view = measureView(byMoves, circle, { squares: true, outline: true });
    expect(view.label).toBe('10 ft radius');
    expect(view.circle).toBeDefined();
    // 2, 4, 4, 2
    expect(view.highlight).toHaveLength(12);
  });

  it('goes through stops, with each leg at its stop and the whole at the end', () => {
    const squares = measureView(
      ctx,
      { kind: 'squares', from: { x: 0, y: 5 }, stops: [{ x: 2, y: 5 }], to: { x: 2, y: 8 } },
      look,
    );
    expect(squares.label).toBe('25 ft');
    expect(squares.legLabels).toEqual([{ at: { x: 125, y: 275 }, text: '10 ft' }]);
    const ruler = measureView(
      ctx,
      { kind: 'ruler', from: { x: 0, y: 0 }, stops: [{ x: 3, y: 4 }], to: { x: 3, y: 6 } },
      look,
    );
    expect(ruler.label).toBe('35 ft');
    expect(ruler.legLabels?.map((leg) => leg.text)).toEqual(['25 ft']);
    expect(ruler.line).toHaveLength(3);
    // no stops, no legs
    expect(
      measureView(ctx, { kind: 'ruler', from: { x: 0, y: 0 }, to: { x: 3, y: 4 } }, look).legLabels,
    ).toBeUndefined();
  });

  it('tells measures apart by their stops', () => {
    const measure = { kind: 'ruler' as const, from: { x: 0, y: 0 }, to: { x: 3, y: 4 } };
    expect(sameMeasure(measure, { ...measure, stops: [{ x: 1, y: 1 }] })).toBe(false);
    expect(sameMeasure({ ...measure, stops: [{ x: 1, y: 1 }] }, { ...measure, stops: [{ x: 1, y: 1 }] })).toBe(true);
  });

  it('lights up and names what a steps measure runs into', () => {
    const goblin = { id: 'g', sceneId: 'scene', name: 'Goblin #2', imageUrl: null, cell: { x: 2, y: 5 } } as VttToken;
    const map: VttPathMap = {
      width: 20,
      height: 20,
      size: 1,
      terrain: new Set(),
      blocked: new Set([cellId(2, 5)]),
      occupied: new Set(),
      holders: new Map([[cellId(2, 5), goblin]]),
      notes: new Map(),
      stepCost: () => 1,
    };
    const measure = withWarnings({ kind: 'squares', from: { x: 0, y: 5 }, to: { x: 4, y: 5 } }, map, squareGrid);
    expect(measure.blocked).toEqual([{ x: 2, y: 5 }]);
    const view = measureView(ctx, measure, look);
    expect(view.label).toBe('20 ft; through Goblin #2');
    expect(view.blocked).toEqual([{ x: 2, y: 5 }]);
    // shapes don't move anyone
    const circle = { kind: 'circle' as const, from: { x: 0, y: 5 }, to: { x: 4, y: 5 } };
    expect(withWarnings(circle, map, squareGrid)).toBe(circle);
  });

  it('draws a shape onto the grid as a measure snaps and covers it, kept to the scene', () => {
    const middle = shapeRules({ origin: 'middle', cover: 'center' }, system);
    const circle = drawnShape('circle', { x: 5.2, y: 5.7 }, { x: 6.1, y: 5.2 }, false, squareGrid, middle, scene);
    expect(circle.shape.from).toEqual({ x: 5.5, y: 5.5 });
    // a 1-cell radius round a cell's middle: it and its four neighbours
    expect(circle.cells).toHaveLength(5);
    const line = drawnShape('line', { x: 18.5, y: 0.5 }, { x: 25.5, y: 0.5 }, false, squareGrid, middle, scene);
    expect(line.cells.map((c) => c.x)).toEqual([18, 19]);
    const square = drawnShape('square', { x: 2.5, y: 2.5 }, { x: 3.5, y: 3.5 }, false, squareGrid, middle, scene);
    expect(square.cells).toHaveLength(4);
  });

  it('prices a big footprint by all of it: a Large creature through a 5 ft gap still steps on the terrain', () => {
    // rubble at x 4 on rows 0 and 2, a one-cell gap at row 1
    const rubble = { ...ctx, terrain: new Set([cellId(4, 0), cellId(4, 2)]) };
    const large = routeView(
      rubble,
      [
        { x: 0, y: 1 },
        { x: 6, y: 1 },
      ],
      2,
      true,
    );
    // its 2 × 2 footprint, top-left at row 1, also covers row 2: the steps onto x 3 and x 4 touch the rubble
    expect(large.label).toBe('40 ft (10 ft difficult)');
    const medium = routeView(
      rubble,
      [
        { x: 0, y: 1 },
        { x: 6, y: 1 },
      ],
      1,
      true,
    );
    expect(medium.label).toBe('30 ft');
  });
});
