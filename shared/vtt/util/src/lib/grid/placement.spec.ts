import { VttGrid } from './geometry';
import { nearestFreeCell } from './placement';
import { squareGrid } from './square';

const grid: VttGrid = { cellPx: 70, gridOffset: { x: 0, y: 0 }, widthCells: 10, heightCells: 10 };

describe('nearestFreeCell', () => {
  it('takes the start when it is free', () => {
    expect(nearestFreeCell(grid, squareGrid, [], { x: 4, y: 4 }, 1)).toEqual({ x: 4, y: 4 });
  });

  it('steps out of the way of a token there', () => {
    const at = nearestFreeCell(grid, squareGrid, [{ cell: { x: 4, y: 4 }, sizeCells: 1 }], { x: 4, y: 4 }, 1);
    expect(Math.max(Math.abs(at.x - 4), Math.abs(at.y - 4))).toBe(1);
  });

  it('keeps a Large token clear of others and on the scene', () => {
    const at = nearestFreeCell(grid, squareGrid, [{ cell: { x: 8, y: 8 }, sizeCells: 2 }], { x: 9, y: 9 }, 2);
    expect(at.x + 2 <= 10 && at.y + 2 <= 10).toBe(true);
    expect(at.x + 2 <= 8 || at.y + 2 <= 8).toBe(true);
  });

  it('falls back to the start on a full scene', () => {
    const tiny: VttGrid = { ...grid, widthCells: 1, heightCells: 1 };
    expect(nearestFreeCell(tiny, squareGrid, [{ cell: { x: 0, y: 0 }, sizeCells: 1 }], { x: 0, y: 0 }, 1)).toEqual({
      x: 0,
      y: 0,
    });
  });
});
