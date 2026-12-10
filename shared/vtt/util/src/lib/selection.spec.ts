import { boxBetween, inBox } from './selection';

const token = (id: string, x: number, y: number, sizeCells = 1) => ({ id, cell: { x, y }, sizeCells });

describe('inBox', () => {
  const tokens = [token('goblin', 2, 2), token('ogre', 5, 5, 2), token('far', 10, 10)];

  it('takes the tokens whose center is inside, whichever way it was dragged', () => {
    const ids = (from: { x: number; y: number }, to: { x: number; y: number }) =>
      inBox(tokens, from, to).map((t) => t.id);
    expect(ids({ x: 1, y: 1 }, { x: 7, y: 7 })).toEqual(['goblin', 'ogre']);
    expect(ids({ x: 7, y: 7 }, { x: 1, y: 1 })).toEqual(['goblin', 'ogre']);
  });

  it("doesn't take a big token whose edge it only brushes", () => {
    // the ogre covers 5 to 7; its center is at 6
    expect(inBox(tokens, { x: 4, y: 4 }, { x: 5.5, y: 5.5 }).map((t) => t.id)).toEqual([]);
  });

  it('takes a center on the edge', () => {
    expect(inBox(tokens, { x: 2.5, y: 2.5 }, { x: 4, y: 4 }).map((t) => t.id)).toEqual(['goblin']);
  });
});

describe('boxBetween', () => {
  it('is the same box from either corner', () => {
    expect(boxBetween({ x: 4, y: 1 }, { x: 1, y: 3 })).toEqual({ x: 1, y: 1, width: 3, height: 2 });
  });
});
