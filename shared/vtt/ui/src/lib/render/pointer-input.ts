import { VTT_DRAG_TYPE, vttDragSize, VttPoint } from '@ttrpg-ui/shared/vtt/models';
import { wheelZoomFactor } from '@ttrpg-ui/shared/vtt/util';
import { VttToolHandler, VttToolPointer } from '../canvas-api';

export interface VttInputTarget {
  /** The pointer in every space; null while there's no scene */
  pointer(screen: VttPoint, event: MouseEvent): VttToolPointer | null;
  tool(): VttToolHandler | null;
  panBy(dx: number, dy: number): void;
  zoomAround(screen: VttPoint, factor: number): void;
  /** A right-click that didn't pan: the menu for that spot (client: page pixels, to place a menu) */
  menu(screen: VttPoint, client: VttPoint): void;
  /** The page's drag data over the canvas, with its footprint when it said; null when it left */
  dragOver(screen: VttPoint | null, sizeCells: number | null): void;
  /** The page's drag data dropped (what it set under VTT_DRAG_TYPE) */
  drop(screen: VttPoint, payload: string, sizeCells: number): void;
}

/** A right press that moves less than this (CSS pixels) before it's let go is a click: it opens the menu */
const MENU_SLOP_PX = 6;

/**
 * The canvas's only pointer listeners, outside Angular and outside Pixi's event system (off). A left
 * press goes to the picked tool; right or middle drag pans; two fingers pinch and pan; the wheel
 * zooms around the pointer; a right-click that doesn't pan opens the page's menu; the page's own drags
 * (VTT_DRAG_TYPE) can be dropped. Holding Space makes a left drag pan too (a trackpad has no right drag).
 * Nothing here sets a signal, so moves never run change detection. Shift + right-click is left to the
 * browser (its menu, Inspect).
 */
export class VttPointerInput {
  private readonly pointers = new Map<number, VttPoint>();
  private mode: 'tool' | 'pan' | 'pinch' | null = null;
  private last: VttPoint | null = null;
  private pinch: { distance: number; middle: VttPoint } | null = null;
  /** a right press, until it moves past MENU_SLOP_PX (then it's a pan) */
  private menuFrom: VttPoint | null = null;
  /** Space is held down, with nothing on the page to type in */
  private spaceHeld = false;
  /** the right button, pressed during a left drag (a chord: it comes as a move, not a press) */
  private rightHeld = false;
  /** the tool's pointer when it last moved, for a key that acts where it is (S: a stop) */
  private toolPointer: VttToolPointer | null = null;
  private bounds: DOMRect;

  constructor(
    private readonly element: HTMLElement,
    private readonly target: VttInputTarget,
  ) {
    this.bounds = element.getBoundingClientRect();
  }

  attach(): void {
    this.element.addEventListener('pointerdown', this.down);
    this.element.addEventListener('pointermove', this.move);
    this.element.addEventListener('pointerup', this.up);
    this.element.addEventListener('pointercancel', this.cancel);
    this.element.addEventListener('wheel', this.wheel, { passive: false });
    this.element.addEventListener('contextmenu', this.noMenu);
    this.element.addEventListener('dragover', this.dragOver);
    this.element.addEventListener('dragleave', this.dragLeave);
    this.element.addEventListener('drop', this.drop);
    window.addEventListener('keydown', this.key);
    // first, before the page's own keys: Backspace mid-drag is a stop dropped, not the selection removed
    window.addEventListener('keydown', this.keyFirst, true);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.release);
  }

  detach(): void {
    this.element.removeEventListener('pointerdown', this.down);
    this.element.removeEventListener('pointermove', this.move);
    this.element.removeEventListener('pointerup', this.up);
    this.element.removeEventListener('pointercancel', this.cancel);
    this.element.removeEventListener('wheel', this.wheel);
    this.element.removeEventListener('contextmenu', this.noMenu);
    this.element.removeEventListener('dragover', this.dragOver);
    this.element.removeEventListener('dragleave', this.dragLeave);
    this.element.removeEventListener('drop', this.drop);
    window.removeEventListener('keydown', this.key);
    window.removeEventListener('keydown', this.keyFirst, true);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.release);
  }

  /** After a resize, or anything else that moves the canvas on the page */
  measure(): void {
    this.bounds = this.element.getBoundingClientRect();
  }

  /** Drop the gesture in progress (another tool was picked, the scene changed) */
  reset(): void {
    if (this.mode === 'tool') this.target.tool()?.cancel();
    this.mode = null;
    this.menuFrom = null;
    this.rightHeld = false;
  }

  private screen(event: { clientX: number; clientY: number }): VttPoint {
    return { x: event.clientX - this.bounds.left, y: event.clientY - this.bounds.top };
  }

  private pinchOf(): { distance: number; middle: VttPoint } | null {
    const [first, second] = [...this.pointers.values()];
    if (!first || !second) return null;
    return {
      distance: Math.hypot(first.x - second.x, first.y - second.y),
      middle: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    };
  }

  private readonly down = (event: PointerEvent) => {
    if (browserMenu(event)) return;
    event.preventDefault();
    this.measure();
    const screen = this.screen(event);
    this.pointers.set(event.pointerId, screen);
    this.element.setPointerCapture(event.pointerId);
    if (this.pointers.size === 2) {
      // a second finger: whatever the first started becomes a pinch
      if (this.mode === 'tool') this.target.tool()?.cancel();
      this.mode = 'pinch';
      this.pinch = this.pinchOf();
      this.menuFrom = null;
      return;
    }
    if (this.pointers.size > 2) return;
    const pointer = this.target.pointer(screen, event);
    if (event.button === 1 || event.button === 2 || (event.button === 0 && this.spaceHeld) || !pointer) {
      this.mode = 'pan';
      this.last = screen;
      this.menuFrom = event.button === 2 && pointer ? screen : null;
      return;
    }
    this.mode = 'tool';
    this.rightHeld = false;
    this.toolPointer = pointer;
    this.target.tool()?.down(pointer);
  };

  private readonly move = (event: PointerEvent) => {
    const screen = this.screen(event);
    if (!this.pointers.has(event.pointerId)) {
      // while Space is held the cursor is the pan's grab, not the tool's
      if (this.mode === null && event.pointerType === 'mouse' && !this.spaceHeld) {
        const pointer = this.target.pointer(screen, event);
        if (pointer) this.target.tool()?.hover?.(pointer);
      }
      return;
    }
    this.pointers.set(event.pointerId, screen);
    if (this.mode === 'pinch') {
      const next = this.pinchOf();
      if (this.pinch && next && this.pinch.distance > 0) {
        this.target.zoomAround(next.middle, next.distance / this.pinch.distance);
        this.target.panBy(next.middle.x - this.pinch.middle.x, next.middle.y - this.pinch.middle.y);
      }
      this.pinch = next;
    } else if (this.mode === 'pan' && this.last) {
      this.target.panBy(screen.x - this.last.x, screen.y - this.last.y);
      this.last = screen;
      const from = this.menuFrom;
      if (from && Math.hypot(screen.x - from.x, screen.y - from.y) > MENU_SLOP_PX) this.menuFrom = null;
    } else if (this.mode === 'tool') {
      const pointer = this.target.pointer(screen, event);
      if (pointer) this.toolPointer = pointer;
      if (pointer) this.chord(event, pointer);
      if (pointer && this.mode === 'tool') this.target.tool()?.move(pointer);
    }
  };

  /**
   * A mouse's other buttons during a left drag come as moves: the right pressed adds a stop; the left let go with
   * the right still down ends the drag there (the pointer's own up waits for every button)
   */
  private chord(event: PointerEvent, pointer: VttToolPointer): void {
    if (event.pointerType !== 'mouse') return;
    const right = (event.buttons & 2) !== 0;
    if (right && !this.rightHeld) this.target.tool()?.addStop?.(pointer);
    this.rightHeld = right;
    if ((event.buttons & 1) === 0) {
      this.target.tool()?.up(pointer);
      this.mode = null;
    }
  }

  private readonly up = (event: PointerEvent) => {
    if (!this.pointers.delete(event.pointerId)) return;
    if (this.mode === 'tool') {
      const pointer = this.target.pointer(this.screen(event), event);
      if (pointer) this.target.tool()?.up(pointer);
      else this.target.tool()?.cancel();
    } else if (this.mode === 'pan' && this.menuFrom) {
      this.target.menu(this.menuFrom, { x: event.clientX, y: event.clientY });
    }
    this.menuFrom = null;
    // after a pinch, wait for every finger to lift before a press counts again
    if (this.mode !== 'pinch' || this.pointers.size === 0) this.mode = null;
    this.pinch = null;
  };

  private readonly cancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    this.reset();
  };

  private readonly wheel = (event: WheelEvent) => {
    event.preventDefault();
    this.measure();
    const screen = this.screen(event);
    // a trackpad pinch (ctrlKey) always zooms
    if (!event.ctrlKey) {
      const pointer = this.target.pointer(screen, event);
      // CSS pixels per line or page (deltaMode 1, 2)
      const unitPx = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      if (pointer && this.target.tool()?.wheel?.(pointer, (event.deltaY || event.deltaX) * unitPx)) return;
    }
    this.target.zoomAround(screen, wheelZoomFactor(event.deltaY, event.deltaMode, event.ctrlKey));
  };

  private readonly noMenu = (event: MouseEvent) => {
    if (!browserMenu(event)) event.preventDefault();
  };

  private readonly dragOver = (event: DragEvent) => {
    const types = event.dataTransfer ? [...event.dataTransfer.types] : [];
    if (!types.includes(VTT_DRAG_TYPE)) return;
    // without preventDefault the browser refuses the drop
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.measure();
    this.target.dragOver(this.screen(event), vttDragSize(types));
  };

  private readonly dragLeave = (event: DragEvent) => {
    // dragleave fires when the pointer moves onto a child too; the canvas has none, but be sure it left
    if (event.relatedTarget instanceof Node && this.element.contains(event.relatedTarget)) return;
    this.target.dragOver(null, null);
  };

  private readonly drop = (event: DragEvent) => {
    const data = event.dataTransfer;
    if (!data || ![...data.types].includes(VTT_DRAG_TYPE)) return;
    event.preventDefault();
    this.target.dragOver(null, null);
    this.measure();
    this.target.drop(this.screen(event), data.getData(VTT_DRAG_TYPE), vttDragSize([...data.types]) ?? 1);
  };

  private readonly key = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.reset();
    if (event.key === ' ' && !typing(event.target) && !this.spaceHeld) {
      this.spaceHeld = true;
      this.element.style.cursor = 'grab';
    }
  };

  /** mid-drag keys, before the page's own: S adds a stop (a trackpad can't right-click mid-drag), Backspace drops it */
  private readonly keyFirst = (event: KeyboardEvent) => {
    if (this.mode !== 'tool' || typingText(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
    const tool = this.target.tool();
    const pointer = this.toolPointer;
    if (event.key === 's' || event.key === 'S') {
      if (!tool?.addStop || !pointer || event.repeat) return;
      tool.addStop(pointer);
    } else if (event.key !== 'Backspace' || !tool?.removeStop?.()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly keyUp = (event: KeyboardEvent) => {
    if (event.key === ' ') this.release();
  };

  /** Space let go, or the window lost focus while it was held */
  private readonly release = () => {
    if (!this.spaceHeld) return;
    this.spaceHeld = false;
    this.element.style.cursor = '';
  };
}

/**
 * Shift + right-click opens the browser's menu (Inspect) instead of panning. On macOS the menu opens on
 * press, before a drag could be told from a click, so it can't depend on whether the pointer moved
 */
function browserMenu(event: MouseEvent): boolean {
  return event.button === 2 && event.shiftKey;
}

/**
 * A field that takes letters and Backspace. A focused button doesn't: it keeps focus after a click (a measure picked
 * in the bar), and the drag's keys must still work
 */
function typingText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || !!target.closest('input, textarea, select');
}

/** Space there types, presses a button or picks a row: it isn't held for panning */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    !!target.closest('input, textarea, select, button, a, [role="button"], [role="option"], [role^="menuitem"]')
  );
}
