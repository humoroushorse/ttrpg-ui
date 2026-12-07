import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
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
import { VttPanelOffset } from '@ttrpg-ui/shared/vtt/models';

const KEY_STEP_PX = 16;
const KEY_BIG_STEP_PX = 64;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * A panel the viewer drags by its header (libVttPanelHandle) or moves with the arrow keys (lib-vtt-panel-move),
 * kept on the window. The offset is applied straight to the element, not through change detection, so the
 * clamp measures where the panel really is.
 */
@Directive({
  selector: '[libVttPanel]',
  exportAs: 'libVttPanel',
  host: {
    tabindex: '-1',
    '[class.g-panel-moving]': 'withKeys()',
    '(keydown)': 'onKey($event)',
    '(window:resize)': 'keepOnScreen()',
  },
})
export class VttPanelDirective {
  readonly libVttPanel = input<VttPanelOffset | null | undefined>(null);
  readonly libVttPanelChange = output<VttPanelOffset>();
  protected readonly withKeys = signal(false);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly announcer = inject(LiveAnnouncer);
  private readonly injector = inject(Injector);
  private applied: VttPanelOffset = { x: 0, y: 0 };

  constructor() {
    effect(() => {
      const offset = this.libVttPanel() ?? { x: 0, y: 0 };
      untracked(() => {
        this.apply(offset);
        // a smaller window than the one it was moved in
        afterNextRender(() => this.keepOnScreen(), { injector: this.injector });
      });
    });
  }

  startDrag(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    const control = (event.target as HTMLElement).closest('button, a, input, select, textarea, mat-select');
    if (event.button !== 0 || control) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const start = { x: event.clientX - this.applied.x, y: event.clientY - this.applied.y };
    const move = (e: PointerEvent) => this.apply(this.clamp({ x: e.clientX - start.x, y: e.clientY - start.y }));
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      this.save();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  moveWithKeys(): void {
    this.withKeys.set(true);
    this.element.focus();
    void this.announcer.announce('Moving the panel. Arrow keys move it, Shift for bigger steps, Enter when done.');
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.withKeys()) return;
    const direction = KEY_MOVES[event.key];
    if (direction) {
      event.preventDefault();
      const step = event.shiftKey ? KEY_BIG_STEP_PX : KEY_STEP_PX;
      const { x, y } = this.applied;
      this.apply(this.clamp({ x: x + direction[0] * step, y: y + direction[1] * step }));
    } else if (event.key === 'Enter' || event.key === 'Escape' || event.key === 'Tab') {
      if (event.key !== 'Tab') event.preventDefault();
      this.withKeys.set(false);
      this.save();
      void this.announcer.announce('Panel moved.');
    }
  }

  protected keepOnScreen(): void {
    const kept = this.clamp(this.applied);
    if (kept.x !== this.applied.x || kept.y !== this.applied.y) {
      this.apply(kept);
      this.save();
    }
  }

  private clamp(next: VttPanelOffset): VttPanelOffset {
    const rect = this.element.getBoundingClientRect();
    const left = rect.left + next.x - this.applied.x;
    const top = rect.top + next.y - this.applied.y;
    const x = Math.min(Math.max(left, 0), Math.max(window.innerWidth - rect.width, 0)) - left;
    const y = Math.min(Math.max(top, 0), Math.max(window.innerHeight - rect.height, 0)) - top;
    return { x: Math.round(next.x + x), y: Math.round(next.y + y) };
  }

  private apply(offset: VttPanelOffset): void {
    this.applied = offset;
    this.element.style.translate = offset.x || offset.y ? `${offset.x}px ${offset.y}px` : '';
  }

  private save(): void {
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

/** The keyboard way to move the libVttPanel it's in */
@Component({
  selector: 'lib-vtt-panel-move',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    @if (panel) {
      <button
        mat-icon-button
        type="button"
        matTooltip="Move panel"
        aria-label="Move panel"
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
