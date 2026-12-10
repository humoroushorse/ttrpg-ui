import { groupMove } from './group-move';

const token = (id: string, x: number, y: number, sizeCells = 1) => ({ id, cell: { x, y }, sizeCells });
const scene = { widthCells: 10, heightCells: 8 };

describe('groupMove', () => {
  it('moves each token by the same amount, keeping their spacing', () => {
    expect(groupMove([token('goblin', 1, 1), token('ogre', 3, 2, 2)], { x: 2, y: 1 }, scene)).toEqual([
      { tokenId: 'goblin', cell: { x: 3, y: 2 } },
      { tokenId: 'ogre', cell: { x: 5, y: 3 } },
    ]);
  });

  it('stops the whole group where its first token reaches an edge', () => {
    // the ogre's right side is at 9 of 10: one more cell; the goblin's top is at 1: one up
    const moves = groupMove([token('goblin', 4, 1), token('ogre', 7, 4, 2)], { x: 3, y: -5 }, scene);
    expect(moves).toEqual([
      { tokenId: 'goblin', cell: { x: 5, y: 0 } },
      { tokenId: 'ogre', cell: { x: 8, y: 3 } },
    ]);
  });

  it('is empty when an edge leaves no room that way, or nothing to move', () => {
    expect(groupMove([token('goblin', 0, 3), token('ogre', 5, 3)], { x: -2, y: 0 }, scene)).toEqual([]);
    expect(groupMove([], { x: 1, y: 1 }, scene)).toEqual([]);
  });

  it('keeps a hundredth of a cell off the grid', () => {
    expect(groupMove([token('pixie', 1, 1, 0.5)], { x: 0.123, y: 0.456 }, scene)).toEqual([
      { tokenId: 'pixie', cell: { x: 1.12, y: 1.46 } },
    ]);
  });
});
