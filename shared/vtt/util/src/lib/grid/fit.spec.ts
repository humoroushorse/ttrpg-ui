import {
  fitGridToArea,
  fitGridToBox,
  gridCellsFor,
  gridOnMap,
  nearestCorner,
  normalizeOffset,
  nudgeGrid,
  resizeGrid,
  scaleGrid,
  setGridCells,
  stretchGrid,
  VTT_CELL_PX_MIN,
} from './fit';

describe('fitting a grid to a map', () => {
  it('puts the box’s cells exactly in it, pinned at its corner', () => {
    // 3 × 3 cells of 70 px, the grid's first line 25 px in
    expect(fitGridToBox({ x: 25 + 140, y: 10 + 70, width: 210, height: 210 }, 3, 3)).toEqual({
      cellPx: 70,
      gridOffset: { x: 25, y: 10 },
      pin: { x: 165, y: 80 },
    });
  });

  it('averages a box drawn a little off square', () => {
    expect(fitGridToBox({ x: 0, y: 0, width: 212, height: 208 }, 3, 3).cellPx).toBeCloseTo(70, 3);
  });

  it('takes a box of more cells one way than the other', () => {
    expect(fitGridToBox({ x: 0, y: 0, width: 500, height: 200 }, 5, 2).cellPx).toBe(100);
  });

  it('keeps the offset within the first cell', () => {
    expect(normalizeOffset({ x: 150, y: -10 }, 70)).toEqual({ x: 10, y: 60 });
  });

  it('nudges the grid and its pin together, past the edge without jumping a cell', () => {
    const draft = { cellPx: 70, gridOffset: { x: 5, y: 5 }, pin: { x: 145, y: 75 } };
    expect(nudgeGrid(draft, -6, 1)).toEqual({ cellPx: 70, gridOffset: { x: -1, y: 6 }, pin: { x: 139, y: 76 } });
  });

  it('resizes without jumping a cell at the edge', () => {
    // the grid's first line just left of the map's edge: a resize keeps it there, not a cell in
    const resized = scaleGrid({ cellPx: 70, gridOffset: { x: -0.5, y: 0 }, pin: { x: -0.5, y: 0 } }, 71);
    expect(resized.gridOffset).toEqual({ x: -0.5, y: 0 });
  });

  it('saves a map-wide grid from its first whole square on the map', () => {
    expect(gridOnMap({ width: 1400, height: 1050 }, { cellPx: 70, gridOffset: { x: -0.5, y: 215 } })).toEqual({
      cellPx: 70,
      gridOffset: { x: 69.5, y: 5 },
      widthCells: 19,
      heightCells: 14,
    });
    expect(gridOnMap({ width: 1400, height: 1050 }, { cellPx: 70, gridOffset: { x: 0, y: 0 } })).toMatchObject({
      gridOffset: { x: 0, y: 0 },
      widthCells: 20,
      heightCells: 15,
    });
  });

  it('makes a grid from a box over its whole area, square cells', () => {
    // 1000 × 640 px, 10 squares across: 100 px cells, 6 rows (6.4 rounded)
    expect(fitGridToArea({ x: 50, y: 30, width: 1000, height: 640 }, 10)).toEqual({
      cellPx: 100,
      gridOffset: { x: 50, y: 30 },
      pin: { x: 50, y: 30 },
      cells: { x: 10, y: 6 },
    });
  });

  it('changes a drawn grid’s squares: across keeps its width, down only its rows', () => {
    const drawn = { cellPx: 100, gridOffset: { x: 50, y: 30 }, pin: { x: 50, y: 30 }, cells: { x: 10, y: 6 } };
    expect(setGridCells(drawn, 20, 6)).toEqual({
      cellPx: 50,
      gridOffset: { x: 50, y: 30 },
      pin: { x: 50, y: 30 },
      cells: { x: 20, y: 12 },
    });
    expect(setGridCells(drawn, 10, 8)).toEqual({ ...drawn, cells: { x: 10, y: 8 } });
  });

  it('clips a drawn grid to the map', () => {
    // 10 × 6 squares of 100 px from (-150, 30): the first two columns are off the map
    const drawn = { cellPx: 100, gridOffset: { x: -150, y: 30 }, cells: { x: 10, y: 6 } };
    expect(gridOnMap({ width: 900, height: 1000 }, drawn)).toEqual({
      cellPx: 100,
      gridOffset: { x: 50, y: 30 },
      widthCells: 8,
      heightCells: 6,
    });
    // and to its own area: the map is bigger than it
    expect(gridOnMap({ width: 5000, height: 5000 }, { ...drawn, gridOffset: { x: 0, y: 0 } })).toMatchObject({
      widthCells: 10,
      heightCells: 6,
    });
  });

  it('resizes around the pin, or the first corner without one', () => {
    const pinned = resizeGrid({ cellPx: 70, gridOffset: { x: 5, y: 5 }, pin: { x: 145, y: 75 } }, 1);
    expect(pinned.cellPx).toBe(71);
    // the pin is still on a grid corner
    expect(nearestCorner(pinned, { x: 145, y: 75 })).toEqual({ x: 145, y: 75 });
    expect(resizeGrid({ cellPx: 70, gridOffset: { x: 5, y: 5 } }, 0.1)).toEqual({
      cellPx: 70.1,
      gridOffset: { x: 5, y: 5 },
    });
    expect(resizeGrid({ cellPx: 70, gridOffset: { x: 5, y: 5 } }, -1000).cellPx).toBe(VTT_CELL_PX_MIN);
  });

  it('finds the grid corner nearest a point', () => {
    expect(nearestCorner({ cellPx: 70, gridOffset: { x: 5, y: 5 } }, { x: 110, y: 40 })).toEqual({ x: 145, y: 75 });
  });

  it('stretches around the pin so the point pulled follows the pointer', () => {
    const start = { cellPx: 70, gridOffset: { x: 0, y: 0 }, pin: { x: 0, y: 0 } };
    // the corner 10 cells right of the pin, pulled 20 px further right: cells 2 px bigger
    const stretched = stretchGrid(start, { x: 700, y: 0 }, { x: 720, y: 0 });
    expect(stretched?.cellPx).toBe(72);
    expect(stretched?.gridOffset).toEqual({ x: 0, y: 0 });
    // a diagonal pull counts both ways
    expect(stretchGrid(start, { x: 700, y: 700 }, { x: 710, y: 710 })?.cellPx).toBe(71);
    // too close to the pin to mean anything
    expect(stretchGrid(start, { x: 30, y: 20 }, { x: 90, y: 20 })).toBeNull();
  });

  it('counts the whole cells on the map', () => {
    expect(gridCellsFor({ width: 1400, height: 1050 }, { cellPx: 70, gridOffset: { x: 0, y: 0 } })).toEqual({
      widthCells: 20,
      heightCells: 15,
    });
    expect(gridCellsFor({ width: 1400, height: 1050 }, { cellPx: 70, gridOffset: { x: 30, y: 0 } }).widthCells).toBe(
      19,
    );
    expect(gridCellsFor({ width: 100_000, height: 10 }, { cellPx: 10, gridOffset: { x: 0, y: 0 } })).toEqual({
      widthCells: 500,
      heightCells: 1,
    });
  });
});
