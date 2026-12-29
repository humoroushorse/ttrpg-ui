import { Cell } from '@ttrpg-ui/shared/vtt/models';

const ARROW_STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** The cell step an arrow key moves a cursor; null for any other key */
export function arrowStep(key: string): Cell | null {
  return ARROW_STEPS[key] ?? null;
}
