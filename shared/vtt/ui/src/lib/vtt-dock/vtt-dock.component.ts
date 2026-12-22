import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VTT_DOCK_WIDTH_REM } from '@ttrpg-ui/shared/vtt/models';

/** A docked panel's tab */
export interface VttDockTab {
  id: string;
  label: string;
  /** a Material icon name */
  icon: string;
}

/** the room a narrow screen keeps beside the dock, in rem: enough to see it's over the map */
const NARROW_ROOM_REM = 4;
const KEY_STEP_REM = 1;
const KEY_BIG_STEP_REM = 4;

/**
 * The page's side dock: panels as tabs in a sidenav at the right edge, beside the page's content (ng-content), which
 * it pushes over on a wide screen and opens over below that. It shows when it has a tab. Collapsed, it's a strip of
 * the tabs' icons.
 *
 * Floating panels go in `[vttFloating]` (`<ng-container ngProjectAs="[vttFloating]">`): a layer as wide as the
 * whole page, under the dock too, so the dock opening doesn't move the edge they're placed from (lib-vtt-panel
 * shows them aside on the map's side meanwhile).
 *
 * The tabs are Material's (a tab nav bar over one panel, as DM tools' tab group looks), arrow keys moving between
 * them and Enter showing one. Its width is dragged or keyed by its left edge (a separator), from
 * VTT_DOCK_WIDTH_REM.min to half the page. Tabs reorder by dragging or the tab menu, and a tab dragged out onto the page floats there.
 *
 * Each tab's content is the page's template for it (templates, by tab id), so a panel is the same component docked
 * or floating; every tab stays drawn while docked, the others hidden, so what's typed in one is kept.
 */
@Component({
  selector: 'lib-vtt-dock',
  imports: [
    CdkDrag,
    CdkDropList,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSidenavModule,
    MatTabsModule,
    MatTooltipModule,
    NgTemplateOutlet,
  ],
  templateUrl: './vtt-dock.component.html',
  styleUrl: './vtt-dock.component.scss',
  host: {
    '(window:resize)': 'measure()',
    '(focusin)': 'focusInside = true',
    '(focusout)': 'onFocusOut($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttDockComponent {
  readonly tabs = input<readonly VttDockTab[]>([]);
  /** the tab shown */
  readonly active = input<string | null>(null);
  readonly collapsed = input(false);
  /** room to sit beside the content (SharedScreenService's wide) */
  readonly wide = input(false);
  readonly widthRem = input<number>(VTT_DOCK_WIDTH_REM.default);
  readonly templates = input<Readonly<Record<string, TemplateRef<unknown>>>>({});
  /** a dockable panel is being dragged: the drop strip shows, lit when it's over it */
  readonly dragging = input(false);
  readonly dropOver = input(false);

  readonly activeChange = output<string>();
  readonly collapsedChange = output<boolean>();
  readonly tabMove = output<{ id: string; index: number }>();
  /** a tab dragged out onto the page: its panel's corner goes at the point (client pixels) */
  readonly tabFloat = output<{ id: string; at: { x: number; y: number } }>();
  /** while the edge is dragged (done false), and when it's let go or keyed */
  readonly widthChange = output<{ widthRem: number; done: boolean }>();

  protected readonly minRem = VTT_DOCK_WIDTH_REM.min;
  protected readonly mode = computed(() => (this.wide() || this.collapsed() ? 'side' : 'over'));
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly sidenav = viewChild(MatSidenav, { read: ElementRef });
  private readonly injector = inject(Injector);
  /** the page's width */
  private readonly pageWidthPx = signal(0);
  private readonly floating = viewChild<ElementRef<HTMLElement>>('floating');
  private readonly roomRem = computed(() => this.pageWidthPx() / this.rem());
  protected readonly maxRem = computed(() => {
    const room = this.roomRem();
    const max = this.wide() ? room / 2 : room - NARROW_ROOM_REM;
    return Math.max(Math.floor(max), this.minRem);
  });
  protected readonly shownRem = computed(() => Math.min(Math.max(this.widthRem(), this.minRem), this.maxRem()));
  /** the CSS width: the strip's own when collapsed; else capped by the page, which may have shrunk since */
  protected readonly width = computed(() => {
    if (this.collapsed()) return null;
    const room = this.wide() ? '50%' : `100% - ${NARROW_ROOM_REM}rem`;
    return `min(${this.widthRem()}rem, ${room})`;
  });
  protected readonly activeIndex = computed(() => this.tabs().findIndex((tab) => tab.id === this.active()));
  /** focus was in the dock: when what had it goes (a tab closed, the dock collapsed), it goes to the dock's own */
  protected focusInside = false;

  constructor() {
    afterNextRender(() => this.measure());
    effect(() => {
      this.tabs();
      this.collapsed();
      this.active();
      untracked(() => afterNextRender(() => this.keepFocus(), { injector: this.injector }));
    });
    // opened over the map (a panel opened, a strip icon): focus goes in with it, as into a dialog
    let wasCollapsed: boolean | null = null;
    effect(() => {
      const collapsed = this.collapsed();
      const over = this.mode() === 'over';
      untracked(() => {
        const active = this.active();
        if (wasCollapsed && !collapsed && over && active !== null) {
          afterNextRender(() => this.focusTab(active), { injector: this.injector });
        }
        wasCollapsed = collapsed;
      });
    });
  }

  protected tabId(id: string): string {
    return `vtt-dock-tab-${id}`;
  }
  /** a tab from the collapsed strip: the dock opens on it */
  protected open(id: string): void {
    this.activeChange.emit(id);
    this.collapsedChange.emit(false);
  }

  /** the tab menu's Move left and Move right */
  protected moveActive(step: -1 | 1): void {
    const id = this.active();
    const index = this.activeIndex();
    if (id === null || index < 0) return;
    this.tabMove.emit({ id, index: index + step });
  }

  protected onDrop(event: CdkDragDrop<unknown, unknown, string>): void {
    const id = event.item.data;
    if (event.isPointerOverContainer) {
      if (event.currentIndex !== event.previousIndex) this.tabMove.emit({ id, index: event.currentIndex });
      return;
    }
    // let go on the page, not somewhere else in the dock
    const dock = this.sidenav()?.nativeElement.getBoundingClientRect();
    if (dock && event.dropPoint.x < dock.left) this.tabFloat.emit({ id, at: event.dropPoint });
  }

  /** Escape closes the dock opened over the map, unless what has focus used it */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || this.mode() !== 'over') return;
    event.preventDefault();
    this.collapsedChange.emit(true);
  }

  protected startResize(event: PointerEvent): void {
    const dock = this.sidenav()?.nativeElement;
    if (event.button !== 0 || !dock) return;
    event.preventDefault();
    const edge = event.currentTarget as HTMLElement;
    edge.setPointerCapture(event.pointerId);
    const right = dock.getBoundingClientRect().right;
    let widthRem = this.shownRem();
    const move = (e: PointerEvent) => {
      widthRem = this.fit((right - e.clientX) / this.rem());
      this.widthChange.emit({ widthRem, done: false });
    };
    const end = () => {
      edge.removeEventListener('pointermove', move);
      edge.removeEventListener('pointerup', end);
      edge.removeEventListener('pointercancel', end);
      this.widthChange.emit({ widthRem, done: true });
    };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', end);
    edge.addEventListener('pointercancel', end);
  }

  /** the separator's keys: Left widens (the edge moves left), Right narrows, Home and End the least and most */
  protected onEdgeKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? KEY_BIG_STEP_REM : KEY_STEP_REM;
    const now = this.shownRem();
    const next =
      event.key === 'ArrowLeft'
        ? now + step
        : event.key === 'ArrowRight'
          ? now - step
          : event.key === 'Home'
            ? this.minRem
            : event.key === 'End'
              ? this.maxRem()
              : null;
    if (next === null) return;
    event.preventDefault();
    this.widthChange.emit({ widthRem: this.fit(next), done: true });
  }

  protected resetWidth(): void {
    this.widthChange.emit({ widthRem: VTT_DOCK_WIDTH_REM.default, done: true });
  }

  protected onFocusOut(event: FocusEvent): void {
    const to = event.relatedTarget;
    // null: focus went nowhere, or what had it was removed; keepFocus tells which
    if (to instanceof Node) this.focusInside = this.element.contains(to);
  }

  protected measure(): void {
    const width = this.element.getBoundingClientRect().width;
    this.pageWidthPx.set(width);
    // straight to the element: the panels measure themselves against it in the same render, before change detection
    const floating = this.floating()?.nativeElement;
    if (floating) floating.style.width = `${width}px`;
  }

  private keepFocus(): void {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (!this.focusInside || !lost) return;
    const active = this.active();
    if (this.collapsed() || active === null) this.element.querySelector<HTMLElement>('.vtt-dock-expand')?.focus();
    else this.focusTab(active);
  }

  private focusTab(id: string): void {
    this.element.querySelector<HTMLElement>(`#${this.tabId(id)}`)?.focus();
  }

  /** within the least and the most, to a quarter rem */
  private fit(widthRem: number): number {
    return Math.round(Math.min(Math.max(widthRem, this.minRem), this.maxRem()) * 4) / 4;
  }

  private rem(): number {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }
}
