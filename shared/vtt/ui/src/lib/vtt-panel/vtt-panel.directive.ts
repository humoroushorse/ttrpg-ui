import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VTT_DOCK_DROP_REM, VTT_PANEL_DOCK, VttPanelOffset } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelStack } from './vtt-panel-stack';

const KEY_STEP_PX = 16;
/** the smallest a panel resizes to when its styles don't say */
const MIN_WIDTH_REM = 10;
const MIN_HEIGHT_REM = 6;
const KEY_BIG_STEP_PX = 64;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * A panel the viewer drags by its header (libVttPanelHandle) and resizes by its grip (lib-vtt-panel-frame's), or
 * moves and resizes with the keys (lib-vtt-panel-move). Its smallest size is --vtt-panel-min-width and
 * --vtt-panel-min-height (rem, the page's styles; else 10 by 6). The offset and size are applied straight to the
 * element, not through change detection, so the clamp measures where the panel really is.
 *
 * Where the viewer put it (the offset saved) and where it shows can differ: it shows within what it's seen through
 * (the nearest ancestor that clips, the map's side of a dock) and the window, moved and shrunk to fit only for as
 * long as they're smaller. So the dock opening, or a smaller window, moves it aside, and it goes back after. Only the
 * viewer's own moves and resizes save. The page places panels from the whole page, not the map's side, so the dock
 * doesn't move what their offsets count from.
 *
 * Where the page has a dock (VTT_PANEL_DOCK) that takes it, the panel docks when let go on the drop strip at the
 * right edge (with Alt held, it goes flush to the edge instead) or from the frame's Dock. Docked, it neither moves
 * nor resizes, and fills the tab whatever the page's styles say (class vtt-panel-docked).
 */
@Directive({
  selector: '[libVttPanel]',
  exportAs: 'libVttPanel',
  host: {
    tabindex: '-1',
    // its own layer: nothing of a panel under it shows through; and the pointer, in a layer that lets it through
    // to the map (lib-vtt-dock's)
    style: 'isolation: isolate; pointer-events: auto',
    '[style.z-index]': 'layer()',
    '[class.g-panel-moving]': 'withKeys()',
    '[class.vtt-panel-docked]': 'docked()',
    '(keydown)': 'onKey($event)',
    '(window:resize)': 'show()',
    '(pointerdown)': 'toFront()',
    '(focusin)': 'toFront()',
  },
})
export class VttPanelDirective {
  readonly libVttPanel = input<VttPanelOffset | null | undefined>(null);
  /** what the panel is, for which one is in front: the id its position is kept under */
  readonly libVttPanelId = input<string | null>(null);
  private readonly stack = inject(VttPanelStack);
  private readonly dock = inject(VTT_PANEL_DOCK, { optional: true });
  readonly dockable = computed(() => {
    const id = this.libVttPanelId();
    return !!id && !!this.dock?.dockable(id);
  });
  readonly docked = computed(() => this.dockable() && !!this.dock?.docked(this.libVttPanelId() ?? ''));
  protected readonly layer = computed(() => {
    const id = this.libVttPanelId();
    if (this.docked()) return null;
    return id ? this.stack.layer(id) : 1;
  });
  readonly libVttPanelChange = output<VttPanelOffset>();
  protected readonly withKeys = signal(false);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly announcer = inject(LiveAnnouncer);
  private readonly injector = inject(Injector);
  /** where it's shown */
  private applied: VttPanelOffset = { x: 0, y: 0 };
  /** where the viewer put it, the offset saved */
  private placed: VttPanelOffset = { x: 0, y: 0 };
  /** the nearest ancestor that clips it, found once; null: none */
  private clipping: Element | null | undefined;
  /** resized in this keyboard turn, for what's said when it ends */
  private resizedWithKeys = false;

  constructor() {
    // a panel just docked or floated: in its place once drawn (the effect's offset first), and focused
    afterNextRender(() => this.arrive(), { injector: this.injector });
    // what it's seen through can change size without the window (the dock opening, closing, resized)
    afterNextRender(() => this.watchRoom(), { injector: this.injector });
    effect(() => {
      const offset = this.libVttPanel() ?? { x: 0, y: 0 };
      const docked = this.docked();
      untracked(() => {
        this.placed = offset;
        this.apply(docked ? { x: 0, y: 0 } : offset);
        // a smaller window, or less room, than the one it was put in
        if (!docked) afterNextRender(() => this.show(), { injector: this.injector });
      });
    });
  }
  startDrag(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    const control = (event.target as HTMLElement).closest('button, a, input, select, textarea, mat-select');
    if (event.button !== 0 || control || this.docked()) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const id = this.libVttPanelId() ?? '';
    const dock = this.dockable() ? this.dock : null;
    const start = { x: event.clientX - this.applied.x, y: event.clientY - this.applied.y };
    let overStrip = false;
    const move = (e: PointerEvent) => {
      const nearEdge = e.clientX >= this.bounds().right - VTT_DOCK_DROP_REM * this.rem();
      overStrip = !!dock && nearEdge && !e.altKey;
      dock?.dragging(id, overStrip);
      const next = this.clamp({ ...this.applied, x: e.clientX - start.x, y: e.clientY - start.y });
      this.apply(nearEdge && e.altKey ? this.flushRight(next) : next);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      dock?.dragging(null, false);
      // docked, nothing's saved: floated again later, it goes back where it was
      if (overStrip && dock) dock.dock(id);
      else this.save();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  /** the grip's drag: the size follows the pointer, from the bottom right corner */
  startResize(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    // the header's drag isn't started; the panel still comes to the front
    event.stopPropagation();
    this.toFront();
    const grip = event.currentTarget as HTMLElement;
    grip.setPointerCapture(event.pointerId);
    const rect = this.element.getBoundingClientRect();
    const start = { x: event.clientX - rect.width, y: event.clientY - rect.height };
    const move = (e: PointerEvent) => this.resizeTo(e.clientX - start.x, e.clientY - start.y);
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      this.save();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  /** back to the size its styles give it */
  resetSize(): void {
    const { x, y } = this.applied;
    this.apply({ x, y });
    this.save();
    void this.announcer.announce('Panel back to its own size.');
  }

  protected toFront(): void {
    const id = this.libVttPanelId();
    if (id && !this.docked()) this.stack.toFront(id);
  }
  /** the frame's Dock or Float */
  toggleDock(): void {
    const id = this.libVttPanelId();
    if (!id || !this.dock || !this.dockable()) return;
    this.withKeys.set(false);
    if (this.docked()) this.dock.float(id);
    else this.dock.dock(id);
  }
  private watchRoom(): void {
    const room = this.clip() ?? this.element.offsetParent;
    // none in tests (jsdom)
    if (!room || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => this.show());
    observer.observe(room);
    this.injector.get(DestroyRef).onDestroy(() => observer.disconnect());
  }
  private arrive(): void {
    const id = this.libVttPanelId();
    const arrival = id && this.dock ? this.dock.arrival(id) : null;
    if (!arrival) return;
    if (arrival.at && !this.docked()) {
      const rect = this.element.getBoundingClientRect();
      const { x, y } = this.applied;
      this.apply(this.clamp({ ...this.applied, x: x + arrival.at.x - rect.left, y: y + arrival.at.y - rect.top }));
      this.save();
    }
    this.element.focus();
  }

  moveWithKeys(): void {
    this.withKeys.set(true);
    this.resizedWithKeys = false;
    this.element.focus();
    void this.announcer.announce(
      'Moving the panel. Arrow keys move it, Alt and the arrows resize it, Shift for bigger steps, Enter when done.',
    );
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.withKeys()) return;
    const direction = KEY_MOVES[event.key];
    if (direction) {
      event.preventDefault();
      const step = event.shiftKey ? KEY_BIG_STEP_PX : KEY_STEP_PX;
      if (event.altKey) {
        const rect = this.element.getBoundingClientRect();
        this.resizeTo(rect.width + direction[0] * step, rect.height + direction[1] * step);
        this.resizedWithKeys = true;
        return;
      }
      const { x, y } = this.applied;
      this.apply(this.clamp({ ...this.applied, x: x + direction[0] * step, y: y + direction[1] * step }));
    } else if (event.key === 'Enter' || event.key === 'Escape' || event.key === 'Tab') {
      if (event.key !== 'Tab') event.preventDefault();
      this.withKeys.set(false);
      this.save();
      void this.announcer.announce(this.resizedWithKeys ? `Panel resized: ${this.sizeWords()}.` : 'Panel moved.');
    }
  }

  /** where the viewer put it, as near as the room allows: a size past it first shrinks, then the place moves on */
  protected show(): void {
    if (this.docked()) return;
    const placed = this.placed;
    this.apply(placed);
    if (placed.width && placed.height) this.resizeTo(placed.width, placed.height);
    this.apply(this.clamp(this.applied));
  }

  /** a size within its smallest and the window's room right and below it */
  private resizeTo(width: number, height: number): void {
    const style = getComputedStyle(this.element);
    const rect = this.element.getBoundingClientRect();
    const bounds = this.bounds();
    const rem = this.rem();
    const minWidth = (parseFloat(style.getPropertyValue('--vtt-panel-min-width')) || MIN_WIDTH_REM) * rem;
    const minHeight = (parseFloat(style.getPropertyValue('--vtt-panel-min-height')) || MIN_HEIGHT_REM) * rem;
    const fit = (size: number, min: number, room: number) => Math.round(Math.max(min, Math.min(size, room)));
    this.apply({
      ...this.applied,
      width: fit(width, minWidth, bounds.right - rect.left),
      height: fit(height, minHeight, bounds.bottom - rect.top),
    });
  }
  /** "24 by 30 rem" */
  private sizeWords(): string {
    const rem = this.rem();
    const rect = this.element.getBoundingClientRect();
    return `${Math.round(rect.width / rem)} by ${Math.round(rect.height / rem)} rem`;
  }
  private rem(): number {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }
  /** where it's kept: what it's seen through, within the window (client pixels) */
  private bounds(): { left: number; top: number; right: number; bottom: number } {
    const room = (this.clip() ?? this.element.offsetParent)?.getBoundingClientRect();
    return {
      left: Math.max(room?.left ?? 0, 0),
      top: Math.max(room?.top ?? 0, 0),
      right: Math.min(room?.right ?? window.innerWidth, window.innerWidth),
      bottom: Math.min(room?.bottom ?? window.innerHeight, window.innerHeight),
    };
  }
  private clip(): Element | null {
    if (this.clipping === undefined) {
      let at = this.element.parentElement;
      while (at && at !== document.body && getComputedStyle(at).overflow === 'visible') at = at.parentElement;
      this.clipping = at && at !== document.body ? at : null;
    }
    return this.clipping;
  }
  private clamp(next: VttPanelOffset): VttPanelOffset {
    const rect = this.element.getBoundingClientRect();
    const bounds = this.bounds();
    const left = rect.left + next.x - this.applied.x;
    const top = rect.top + next.y - this.applied.y;
    const x = Math.min(Math.max(left, bounds.left), Math.max(bounds.right - rect.width, bounds.left)) - left;
    const y = Math.min(Math.max(top, bounds.top), Math.max(bounds.bottom - rect.height, bounds.top)) - top;
    return { ...next, x: Math.round(next.x + x), y: Math.round(next.y + y) };
  }
  /** the same height, its right side on the right edge */
  private flushRight(next: VttPanelOffset): VttPanelOffset {
    const rect = this.element.getBoundingClientRect();
    const left = rect.left + next.x - this.applied.x;
    return { ...next, x: Math.round(next.x + this.bounds().right - rect.width - left) };
  }

  private apply(offset: VttPanelOffset): void {
    this.applied = offset;
    const style = this.element.style;
    style.translate = offset.x || offset.y ? `${offset.x}px ${offset.y}px` : '';
    const sized = !!(offset.width && offset.height);
    // docked, it fills its tab, wherever and however big the page's styles put it on the map
    const docked = this.docked();
    style.position = docked ? 'static' : '';
    style.flex = docked ? '1 1 auto' : '';
    style.minHeight = docked ? '0' : '';
    // a size given lifts the page's max-width and max-height, the window being the limit then
    style.width = sized ? `${offset.width}px` : docked ? 'auto' : '';
    style.height = sized ? `${offset.height}px` : docked ? 'auto' : '';
    style.maxWidth = sized || docked ? 'none' : '';
    style.maxHeight = sized || docked ? 'none' : '';
  }

  /** the viewer moved or resized it: where it shows is where they put it */
  private save(): void {
    this.placed = this.applied;
    this.libVttPanelChange.emit(this.applied);
  }
}

/** The header a libVttPanel is dragged by; its buttons and fields keep working */
@Directive({
  selector: '[libVttPanelHandle]',
  host: { class: 'g-panel-handle', '(pointerdown)': 'panel?.startDrag($event)' },
})
export class VttPanelHandleDirective {
  protected readonly panel = inject(VttPanelDirective, { optional: true });
}

/** The keyboard way to move and resize the libVttPanel it's in */
@Component({
  selector: 'lib-vtt-panel-move',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    @if (panel) {
      <button
        mat-icon-button
        type="button"
        matTooltip="Move or resize panel"
        aria-label="Move or resize panel"
        (click)="panel.moveWithKeys()"
      >
        <mat-icon>open_with</mat-icon>
      </button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttPanelMoveComponent {
  protected readonly panel = inject(VttPanelDirective, { optional: true });
}
