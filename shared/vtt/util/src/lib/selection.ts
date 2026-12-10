import { Cell } from '@ttrpg-ui/shared/vtt/models';

/** The box between two corners (in cells, fractions kept), whichever way it was dragged */
export function boxBetween(from: Cell, to: Cell): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  };
}

/**
 * The tokens a selection box takes: those whose center is inside it, edges included, so a big token
 * isn't caught by brushing its edge
 */
export function inBox<T extends { id: string; cell: Cell; sizeCells: number }>(
  tokens: Iterable<T>,
  from: Cell,
  to: Cell,
): T[] {
  const box = boxBetween(from, to);
  const taken: T[] = [];
  for (const token of tokens) {
    const x = token.cell.x + token.sizeCells / 2;
    const y = token.cell.y + token.sizeCells / 2;
    if (x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) taken.push(token);
  }
  return taken;
}
