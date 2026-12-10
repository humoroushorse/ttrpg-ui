import { Cell, VttTokenMove } from '@ttrpg-ui/shared/vtt/models';

interface Placed {
  id: string;
  cell: Cell;
  sizeCells: number;
}

/** Kept to a hundredth of a cell, so positions stay short */
const hundredths = (value: number): number => Math.round(value * 100) / 100;

/**
 * The tokens moved together by `delta` (cells), keeping their spacing: the delta is cut so every one stays
 * on the scene. Empty when it's cut to nothing.
 */
export function groupMove(
  tokens: readonly Placed[],
  delta: Cell,
  scene: { widthCells: number; heightCells: number },
): VttTokenMove[] {
  if (!tokens.length) return [];
  let low = { x: -Infinity, y: -Infinity };
  let high = { x: Infinity, y: Infinity };
  for (const token of tokens) {
    low = { x: Math.max(low.x, -token.cell.x), y: Math.max(low.y, -token.cell.y) };
    high = {
      x: Math.min(high.x, scene.widthCells - token.sizeCells - token.cell.x),
      y: Math.min(high.y, scene.heightCells - token.sizeCells - token.cell.y),
    };
  }
  const x = hundredths(Math.min(Math.max(delta.x, low.x), high.x));
  const y = hundredths(Math.min(Math.max(delta.y, low.y), high.y));
  if (x === 0 && y === 0) return [];
  return tokens.map((token) => ({
    tokenId: token.id,
    cell: { x: hundredths(token.cell.x + x), y: hundredths(token.cell.y + y) },
  }));
}
