import { coneCorners, shapeCells, shapeHas, shapeSize, snapShape, VttShapeSnap } from './shapes';

const MIDDLE: VttShapeSnap = { free: false, origin: 'middle', whole: false };
/** D&D's 5-10-5: every second diagonal costs two */
const alternate = (across: number, down: number) => Math.max(across, down) + Math.floor(Math.min(across, down) / 2);
/** how many cells a shape has in each row, top to bottom */
function rowWidths(cells: { x: number; y: number }[]): number[] {
  const rows = new Map<number, number>();
  for (const cell of cells) rows.set(cell.y, (rows.get(cell.y) ?? 0) + 1);
  return [...rows.entries()].sort(([a], [b]) => a - b).map(([, width]) => width);
}
describe('shapes', () => {
  it('snaps to the middles of cells, or stays where it is off the grid', () => {
    expect(snapShape('circle', { x: 2.2, y: 3.9 }, { x: 6.1, y: 3.1 }, MIDDLE)).toEqual({
      kind: 'circle',
      from: { x: 2.5, y: 3.5 },
      to: { x: 6.5, y: 3.5 },
    });
    expect(snapShape('line', { x: 2.2, y: 3.9 }, { x: 6.1, y: 3.1 }, { ...MIDDLE, free: true }).from).toEqual({
      x: 2.2,
      y: 3.9,
    });
  });

  it('measures a circle by its radius and a line by its length', () => {
    expect(shapeSize({ kind: 'circle', from: { x: 0, y: 0 }, to: { x: 4, y: 0 } })).toBe(4);
    expect(shapeSize({ kind: 'line', from: { x: 0, y: 0 }, to: { x: 3, y: 4 } })).toBe(5);
  });

  it('grows a square from the start cell toward the pointer, the start cell in it', () => {
    const square = snapShape('square', { x: 5.5, y: 5.5 }, { x: 3.2, y: 7.8 }, MIDDLE);
    expect(shapeSize(square)).toBe(3);
    const cells = shapeCells(square, 'center', 20, 20);
    expect(cells).toHaveLength(9);
    expect(cells).toContainEqual({ x: 5, y: 5 });
    expect(cells).toContainEqual({ x: 3, y: 7 });
  });

  it('makes a cone as wide at its end as it is long', () => {
    const cone = { kind: 'cone' as const, from: { x: 0, y: 0 }, to: { x: 4, y: 0 } };
    const [, left, right] = coneCorners(cone);
    expect(Math.hypot(left.x - right.x, left.y - right.y)).toBeCloseTo(4);
    expect(shapeHas(cone, { x: 3, y: 1 })).toBe(true);
    expect(shapeHas(cone, { x: 1, y: 2 })).toBe(false);
  });

  it('counts a cell by its middle, or by half of it', () => {
    // a 1.2-cell circle round the middle of cell (2, 2): its four neighbours' middles are 1 away, its corners' 1.41
    const circle = { kind: 'circle' as const, from: { x: 2.5, y: 2.5 }, to: { x: 3.7, y: 2.5 } };
    expect(shapeCells(circle, 'center', 10, 10)).toHaveLength(5);
    expect(shapeCells({ ...circle, to: { x: 2.9, y: 2.5 } }, 'half', 10, 10)).toEqual([{ x: 2, y: 2 }]);
  });
  it('counts a circle from a grid corner in 5-10-5 moves, as the DMG grid does', () => {
    const circle = (radius: number) =>
      shapeCells({ kind: 'circle', from: { x: 20, y: 20 }, to: { x: 20 + radius, y: 20 } }, 'moves', 40, 40, alternate);
    expect(rowWidths(circle(1))).toEqual([2, 2]);
    expect(rowWidths(circle(2))).toEqual([2, 4, 4, 2]);
    expect(rowWidths(circle(3))).toEqual([2, 4, 6, 6, 4, 2]);
    expect(rowWidths(circle(6)).slice(0, 2)).toEqual([2, 6]);
    // symmetric, and a whole number of rows on each side of the corner
    expect(rowWidths(circle(8))).toEqual([...rowWidths(circle(8))].reverse());
    expect(rowWidths(circle(8))).toHaveLength(16);
  });
  it('counts by moves from a middle start too, its own square in it', () => {
    const cells = shapeCells({ kind: 'circle', from: { x: 5.5, y: 5.5 }, to: { x: 6.5, y: 5.5 } }, 'moves', 20, 20);
    expect(cells).toHaveLength(9);
  });
  it('keeps a cone by moves inside its angle, its start square out', () => {
    const cone = { kind: 'cone' as const, from: { x: 5.5, y: 5.5 }, to: { x: 8.5, y: 5.5 } };
    const cells = shapeCells(cone, 'moves', 20, 20, alternate);
    expect(cells).not.toContainEqual({ x: 5, y: 5 });
    expect(cells).toContainEqual({ x: 8, y: 5 });
    expect(cells).toContainEqual({ x: 8, y: 6 });
    expect(cells).not.toContainEqual({ x: 6, y: 6 });
    expect(cells.every((c) => c.x > 5)).toBe(true);
  });
  it('snaps to a grid corner, and grows in whole squares when counting moves', () => {
    const corner = { free: false, origin: 'corner' as const, whole: true };
    const circle = snapShape('circle', { x: 4.4, y: 3.6 }, { x: 7.2, y: 4.1 }, corner);
    expect(circle.from).toEqual({ x: 4, y: 4 });
    expect(shapeSize(circle)).toBeCloseTo(3);
    expect(shapeSize(snapShape('circle', { x: 4.4, y: 3.6 }, { x: 4.3, y: 3.8 }, corner))).toBeCloseTo(1);
    const square = snapShape('square', { x: 4.4, y: 3.6 }, { x: 1.7, y: 6.2 }, corner);
    expect(square).toEqual({ kind: 'square', from: { x: 4, y: 4 }, to: { x: 2, y: 6 } });
  });
});
