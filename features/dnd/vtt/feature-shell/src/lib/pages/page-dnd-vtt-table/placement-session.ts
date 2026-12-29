import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, signal, untracked } from '@angular/core';
import { Cell, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';

export interface PlacementOptions {
  tool: VttToolId;
  /** where the keyboard cursor starts; null: the scene's middle */
  cursorStart: () => Cell | null;
  cursorLabel: () => string;
  place: (at: Cell) => void;
  escape: () => void;
  onEnd?: () => void;
}

/**
 * Something being put on the map with its own tool (a link's end, a summon, a cast): the tool picked while it lasts
 * and the one before put back after, and the bar's cell cursor. Picking another tool ends it.
 */
export class PlacementSession<T> {
  private readonly store = inject(DndVttTableStore);
  private readonly announcer = inject(LiveAnnouncer);
  readonly current = signal<T | null>(null);
  readonly cursor = signal<Cell | null>(null);
  /** the cursor cell's middle, as a pointer there would be */
  readonly cursorAt = computed(() => {
    const cell = this.cursor();
    return cell ? { x: cell.x + 0.5, y: cell.y + 0.5 } : null;
  });
  private toolBefore: VttToolId = 'select';

  constructor(private readonly options: PlacementOptions) {
    effect(() => {
      if (this.store.tool() !== options.tool && untracked(this.current)) untracked(() => this.end(false));
    });
  }

  begin(state: T): void {
    if (!this.current()) this.toolBefore = this.store.tool();
    this.cursor.set(null);
    this.current.set(state);
    this.store.setTool(this.options.tool);
  }

  end(restoreTool: boolean): void {
    this.options.onEnd?.();
    this.current.set(null);
    this.cursor.set(null);
    const tool = this.options.tool;
    if (restoreTool && this.store.tool() === tool) {
      this.store.setTool(this.toolBefore === tool ? 'select' : this.toolBefore);
    }
  }

  /** the first press puts the cursor at its start without stepping */
  moveCursor(step: Cell): void {
    const scene = this.store.scene();
    if (!scene) return;
    const cursor = this.cursor();
    if (cursor) {
      this.cursor.set({
        x: Math.min(Math.max(cursor.x + step.x, 0), scene.widthCells - 1),
        y: Math.min(Math.max(cursor.y + step.y, 0), scene.heightCells - 1),
      });
    } else {
      const start = this.options.cursorStart() ?? { x: scene.widthCells / 2, y: scene.heightCells / 2 };
      this.cursor.set({ x: Math.floor(start.x), y: Math.floor(start.y) });
    }
    void this.announcer.announce(this.options.cursorLabel(), 'polite');
  }

  cursorPlace(): void {
    const at = this.cursorAt();
    if (at) this.options.place(at);
    else this.moveCursor({ x: 0, y: 0 });
  }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.defaultPrevented && this.current()) this.options.escape();
  }
}
