import { VttScene } from '@ttrpg-ui/shared/vtt/models';
import { clampCell, rectFootprint, VttGrid } from './geometry';
import { gridlessGrid } from './gridless';
import { geometryOf } from './grids';
import { cellsOnLine, squareGrid } from './square';

const grid: VttGrid = { cellPx: 70, gridOffset: { x: 10, y: 20 }, widthCells: 20, heightCells: 15 };

describe('square grid', () => {
  it('finds the cell under a point, offset included', () => {
    expect(squareGrid.cellAt(grid, { x: 10, y: 20 })).toEqual({ x: 0, y: 0 });
    expect(squareGrid.cellAt(grid, { x: 79.9, y: 89.9 })).toEqual({ x: 0, y: 0 });
    expect(squareGrid.cellAt(grid, { x: 80, y: 90 })).toEqual({ x: 1, y: 1 });
    expect(squareGrid.cellAt(grid, { x: 0, y: 0 })).toEqual({ x: -1, y: -1 });
  });

  it('centres a footprint', () => {
    expect(squareGrid.centerOf(grid, { x: 0, y: 0 }, 1)).toEqual({ x: 45, y: 55 });
    expect(squareGrid.centerOf(grid, { x: 2, y: 3 }, 2)).toEqual({ x: 10 + 3 * 70, y: 20 + 4 * 70 });
  });

  it('drops a token on the nearest whole corner, kept on the scene', () => {
    // grabbed at its middle, pointer just inside cell (3, 2)
    expect(squareGrid.place(grid, { x: 3.1, y: 2.9 }, { x: 0.5, y: 0.5 }, 1)).toEqual({ x: 3, y: 2 });
    // a Large token grabbed by its right half
    expect(squareGrid.place(grid, { x: 5.6, y: 5.4 }, { x: 1.5, y: 0.5 }, 2)).toEqual({ x: 4, y: 5 });
    expect(squareGrid.place(grid, { x: 30, y: -4 }, { x: 0.5, y: 0.5 }, 2)).toEqual({ x: 18, y: 0 });
  });

  it('crosses one cell per step on the longer axis', () => {
    expect(cellsOnLine({ x: 0, y: 0 }, { x: 3, y: 0 })).toHaveLength(4);
    expect(cellsOnLine({ x: 0, y: 0 }, { x: 4, y: 2 })).toHaveLength(5);
    expect(cellsOnLine({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([{ x: 2, y: 2 }]);
    const back = cellsOnLine({ x: 5, y: 5 }, { x: 1, y: 3 });
    expect(back[0]).toEqual({ x: 5, y: 5 });
    expect(back.at(-1)).toEqual({ x: 1, y: 3 });
    expect(back).toHaveLength(5);
  });

  it('counts straight and diagonal steps', () => {
    expect(
      squareGrid.route([
        { x: 0, y: 0 },
        { x: 6, y: 0 },
      ]),
    ).toMatchObject({ straight: 6, diagonal: 0 });
    expect(
      squareGrid.route([
        { x: 0, y: 0 },
        { x: 4, y: 4 },
      ]),
    ).toMatchObject({ straight: 0, diagonal: 4 });
    expect(
      squareGrid.route([
        { x: 0, y: 0 },
        { x: 6, y: 2 },
      ]),
    ).toMatchObject({ straight: 4, diagonal: 2 });
    expect(
      squareGrid.route([
        { x: 3, y: 3 },
        { x: 3, y: 3 },
      ]),
    ).toMatchObject({ straight: 0, diagonal: 0 });
  });

  it('counts each leg through waypoints, corners once', () => {
    const route = squareGrid.route([
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 2 },
    ]);
    expect(route).toMatchObject({ straight: 5, diagonal: 0 });
    expect(route.kind === 'steps' && route.cells).toHaveLength(6);
  });

  it('measures from the cell the pointer is in', () => {
    expect(squareGrid.measureAt({ x: 2.7, y: 0.1 })).toEqual({ x: 2, y: 0 });
  });
});

describe('gridless', () => {
  it('drops a token where it is let go, kept on the scene', () => {
    expect(gridlessGrid.place(grid, { x: 3.25, y: 2.75 }, { x: 0.5, y: 0.5 }, 1)).toEqual({ x: 2.75, y: 2.25 });
    expect(gridlessGrid.place(grid, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.5 }, 1)).toEqual({ x: 0, y: 0 });
  });

  it('measures a straight line', () => {
    expect(
      gridlessGrid.route([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
      ]),
    ).toMatchObject({ kind: 'line', length: 5 });
    expect(
      gridlessGrid.route([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 0 },
      ]),
    ).toMatchObject({ length: 9 });
    expect(gridlessGrid.measureAt({ x: 2.7, y: 0.1 })).toEqual({ x: 2.7, y: 0.1 });
  });
});

describe('footprints', () => {
  it('lists the whole cells a token touches', () => {
    expect(rectFootprint({ x: 2, y: 3 }, 2)).toEqual([
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 2, y: 4 },
      { x: 3, y: 4 },
    ]);
    expect(rectFootprint({ x: 2, y: 3 }, 0.5)).toEqual([{ x: 2, y: 3 }]);
    expect(rectFootprint({ x: 2.5, y: 3 }, 1)).toEqual([
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ]);
    expect(rectFootprint({ x: 2, y: 3 }, 0)).toEqual([{ x: 2, y: 3 }]);
  });

  it('tells whether a point is on a token', () => {
    expect(squareGrid.covers({ x: 2, y: 3 }, 2, { x: 3.9, y: 4.9 })).toBe(true);
    expect(squareGrid.covers({ x: 2, y: 3 }, 2, { x: 4, y: 4 })).toBe(false);
  });

  it('keeps a footprint bigger than the scene at the corner', () => {
    expect(clampCell({ ...grid, widthCells: 1, heightCells: 1 }, { x: 3, y: 3 }, 2)).toEqual({ x: 0, y: 0 });
  });
});

describe('geometryOf', () => {
  it('picks the scene grid type', () => {
    expect(geometryOf({ gridType: 'square' } as VttScene)).toBe(squareGrid);
    expect(geometryOf({ gridType: 'none' } as VttScene)).toBe(gridlessGrid);
  });
});
