import {
  applyStroke,
  cellId,
  cellsOf,
  countCells,
  lineCells,
  rectRuns,
  runsContain,
  runsOf,
  withTerrain,
} from './cell-runs';

describe('cell runs', () => {
  it('turns a set of cells into runs per row, merged, and back', () => {
    const cells = ['2,0', '0,0', '1,0', '5,0', '3,2'];
    const runs = runsOf(cells);
    expect(runs).toEqual([
      [0, 0, 2],
      [0, 5, 5],
      [2, 3, 3],
    ]);
    expect([...cellsOf(runs)].sort()).toEqual([...cells].sort());
    expect(countCells(runs)).toBe(5);
  });

  it('makes a rectangle one run a row', () => {
    expect(rectRuns({ x: 1, y: 2, width: 3, height: 2 })).toEqual([
      [2, 1, 3],
      [3, 1, 3],
    ]);
    expect(runsContain(rectRuns({ x: 1, y: 2, width: 3, height: 2 }), { x: 3, y: 3 })).toBe(true);
    expect(runsContain(rectRuns({ x: 1, y: 2, width: 3, height: 2 }), { x: 4, y: 3 })).toBe(false);
  });

  it('draws a straight line of whole cells, both ends included', () => {
    expect(lineCells({ x: 0, y: 0 }, { x: 3, y: 0 })).toHaveLength(4);
    expect(lineCells({ x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    expect(lineCells({ x: 3, y: 1 }, { x: 3, y: 1 })).toEqual([{ x: 3, y: 1 }]);
  });

  it('lets the first cell of a stroke decide whether it marks or unmarks', () => {
    const marked = new Set([cellId(1, 0)]);
    const stroke = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];
    expect([...applyStroke(marked, stroke)].sort()).toEqual(['0,0', '1,0', '2,0']);
    expect([...applyStroke(marked, stroke.slice(1))]).toEqual([]);
  });

  it('counts the steps that end on difficult terrain, not the one it starts on', () => {
    const route = {
      kind: 'steps' as const,
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
      straight: 2,
      diagonal: 0,
    };
    expect(withTerrain(route, new Set(['0,0', '2,0']))).toMatchObject({ difficult: 1, onDifficult: [false, true] });
    expect(withTerrain(route, new Set(['5,5']))).toBe(route);
    expect(withTerrain({ kind: 'line', waypoints: [], length: 3 }, new Set(['0,0']))).toMatchObject({ length: 3 });
  });
});
