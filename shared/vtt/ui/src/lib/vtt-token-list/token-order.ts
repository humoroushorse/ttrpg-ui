import { Cell, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';

/** Reading order: rows top to bottom, then left to right (a hex grid's offset coordinates read the same) */
export function readingOrder<T>(tokens: Iterable<VttToken<T>>): VttToken<T>[] {
  return [...tokens].sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x || a.name.localeCompare(b.name));
}

/** "row 4, column 7": counted from 1, as people say them; a fraction (off the grid) is its cell */
export function placeOf(cell: Cell): string {
  return `row ${Math.floor(cell.y) + 1}, column ${Math.floor(cell.x) + 1}`;
}

const STEPS: Readonly<Record<string, Cell & { direction: string }>> = {
  ArrowUp: { x: 0, y: -1, direction: 'up' },
  ArrowDown: { x: 0, y: 1, direction: 'down' },
  ArrowLeft: { x: -1, y: 0, direction: 'left' },
  ArrowRight: { x: 1, y: 0, direction: 'right' },
};

/** The cell an arrow key steps, and its direction as said ("right"); null for another key */
export function stepOf(key: string): { step: Cell; direction: string } | null {
  const entry = STEPS[key];
  return entry ? { step: { x: entry.x, y: entry.y }, direction: entry.direction } : null;
}

/** One cell that way from the token's spot, kept on the scene; null at the edge or for another key */
export function stepFrom(token: VttToken, key: string, scene: VttScene): Cell | null {
  const step = STEPS[key];
  if (!step) return null;
  const max = { x: scene.widthCells - token.sizeCells, y: scene.heightCells - token.sizeCells };
  const next = {
    x: Math.min(Math.max(token.cell.x + step.x, 0), max.x),
    y: Math.min(Math.max(token.cell.y + step.y, 0), max.y),
  };
  return next.x === token.cell.x && next.y === token.cell.y ? null : next;
}
