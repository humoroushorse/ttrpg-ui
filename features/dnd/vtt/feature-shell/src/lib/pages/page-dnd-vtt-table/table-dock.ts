import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { SharedScreenService } from '@ttrpg-ui/shared/layout/data-access';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelDock } from '@ttrpg-ui/shared/vtt/models';
import { VttDockTab } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DICE_PANEL, TableDice } from './table-dice';
import { LOG_PANEL, TableLog } from './table-log';
import { TablePanels } from './table-panels';
import { ROLLS_PANEL, TableRolls } from './table-rolls';
import { ACTIVE_SPELLS, TableTurn } from './table-turn';

/**
 * The panels the dock takes, with their tabs. Not the token's frame or the selection bar: they follow the selection,
 * so they stay by the map's corner where the viewer looks for them.
 */
const DOCKABLE: Readonly<Record<string, Omit<VttDockTab, 'id'>>> = {
  'token-list': { label: 'Token list', icon: 'format_list_bulleted' },
  layers: { label: 'Layers', icon: 'layers' },
  initiative: { label: 'Turn tracker', icon: 'format_list_numbered' },
  [ACTIVE_SPELLS]: { label: 'Active spells', icon: 'auto_awesome' },
  [DICE_PANEL]: { label: 'Dice', icon: 'casino' },
  [ROLLS_PANEL]: { label: 'Rolls', icon: 'exposure' },
  [LOG_PANEL]: { label: 'Log', icon: 'forum' },
  status: { label: 'Statuses', icon: 'healing' },
  'dm-tools': { label: 'DM tools', icon: 'tune' },
  'stat-block': { label: 'Stat block', icon: 'menu_book' },
  tray: { label: 'Your tokens', icon: 'person_add' },
};
/** a fight starting opens its tab, but doesn't take the viewer away from the one they're in */
const OPENED_BY_OTHERS = ['initiative'];

/**
 * The table's side dock (docs/vtt/controls.md, "Panels"): which panels are docked and in what order, the tab shown,
 * the width, and whether it's collapsed, kept in this browser's table settings. A docked panel keeps its place when
 * closed and comes back to it when opened; opening one (from the toolbar, DM tools, a token's frame) shows its tab.
 * On a wide screen the dock sits beside the map; below that it opens over the map when asked and closes again with
 * Escape or a click on the map, so its open state there isn't kept.
 */
@Injectable()
export class TableDock implements VttPanelDock {
  private readonly settings = inject(VttSettingsService);
  private readonly store = inject(DndVttTableStore);
  private readonly panels = inject(TablePanels);
  private readonly tableTurn = inject(TableTurn);
  private readonly tableDice = inject(TableDice);
  private readonly tableRolls = inject(TableRolls);
  private readonly tableLog = inject(TableLog);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly screen = inject(SharedScreenService);
  readonly wide = computed(() => this.screen.profile() === 'wide');
  private readonly saved = this.settings.dock;
  /** below wide: the dock opened over the map */
  private readonly overOpen = signal(false);
  /** the edge being dragged, not kept until let go */
  private readonly draggedWidth = signal<number | null>(null);
  /** a dockable panel being dragged, for the drop strip */
  readonly dragged = signal<string | null>(null);
  readonly dropOver = signal(false);
  /** panels just docked or floated, to place and focus once drawn */
  private readonly arrivals = new Map<string, { at: { x: number; y: number } | null }>();

  /** the open docked panels, in tab order */
  readonly tabs = computed<VttDockTab[]>(() =>
    this.saved()
      .panels.filter((id) => id in DOCKABLE && this.isOpen(id))
      .map((id) => ({ id, ...DOCKABLE[id] })),
  );
  readonly active = computed(() => {
    const tabs = this.tabs();
    return tabs.find((tab) => tab.id === this.saved().active)?.id ?? tabs[0]?.id ?? null;
  });
  readonly collapsed = computed(() => (this.wide() ? this.saved().collapsed : !this.overOpen()));
  readonly widthRem = computed(() => this.draggedWidth() ?? this.saved().widthRem);

  constructor() {
    // a panel opened while docked shows its tab; those open as the table loads don't
    let before: ReadonlySet<string> | null = null;
    effect(() => {
      const open = new Set(this.tabs().map((tab) => tab.id));
      const ready = this.store.status() === 'ready';
      untracked(() => {
        const last = before;
        before = open;
        if (!last || !ready) return;
        const opened = [...open].filter((id) => !last.has(id) && !OPENED_BY_OTHERS.includes(id));
        if (opened.length) this.reveal(opened[opened.length - 1]);
      });
    });
    effect(() => {
      const covered = this.docked(LOG_PANEL) && !this.inView(LOG_PANEL);
      untracked(() => this.tableLog.covered.set(covered));
    });
  }

  dockable(id: string): boolean {
    return id in DOCKABLE;
  }
  docked(id: string): boolean {
    return this.saved().panels.includes(id);
  }
  /** open, and on the map rather than in the dock */
  floating(id: string): boolean {
    return this.isOpen(id) && !this.docked(id);
  }

  dock(id: string): void {
    if (!this.dockable(id)) return;
    const panels = [...this.saved().panels.filter((p) => p !== id), id];
    this.arrivals.set(id, { at: null });
    this.settings.setDock({ panels, active: id });
    this.setCollapsed(false);
    void this.announcer.announce(`${DOCKABLE[id].label} docked.`);
  }

  float(id: string, at?: { x: number; y: number }): void {
    if (!this.docked(id)) return;
    this.arrivals.set(id, { at: at ?? null });
    this.settings.setDock({ panels: this.saved().panels.filter((p) => p !== id) });
    void this.announcer.announce(`${DOCKABLE[id]?.label ?? 'Panel'} on the map.`);
  }

  dragging(id: string | null, overStrip: boolean): void {
    this.dragged.set(id);
    this.dropOver.set(id !== null && overStrip);
  }

  arrival(id: string): { at: { x: number; y: number } | null } | null {
    const arrival = this.arrivals.get(id) ?? null;
    this.arrivals.delete(id);
    return arrival;
  }

  setActive(id: string): void {
    this.settings.setDock({ active: id });
  }

  setCollapsed(collapsed: boolean): void {
    if (this.wide()) this.settings.setDock({ collapsed });
    else this.overOpen.set(!collapsed);
  }

  setWidth(widthRem: number, done: boolean): void {
    this.draggedWidth.set(done ? null : widthRem);
    if (done) this.settings.setDock({ widthRem });
  }

  /** a tab to a place among the tabs shown; the closed ones keep theirs */
  moveTab(id: string, index: number): void {
    const shown = this.tabs().map((tab) => tab.id);
    const order = shown.filter((p) => p !== id);
    const to = Math.min(Math.max(index, 0), order.length);
    order.splice(to, 0, id);
    let next = 0;
    const panels = this.saved().panels.map((p) => (shown.includes(p) ? order[next++] : p));
    this.settings.setDock({ panels });
    void this.announcer.announce(`${DOCKABLE[id]?.label ?? 'Tab'}, tab ${to + 1} of ${order.length}.`);
  }

  /** a docked panel's tab shown, the dock opened on it */
  reveal(id: string): void {
    if (!this.docked(id)) return;
    this.setActive(id);
    this.setCollapsed(false);
  }

  /**
   * The toolbar's show and hide: a docked panel that's open but out of sight (behind another tab, the dock
   * collapsed) is shown rather than closed.
   */
  setShown(id: string, shown: boolean): void {
    if (!shown && this.docked(id) && this.isOpen(id) && !this.inView(id)) this.reveal(id);
    else this.panels.setShown(id, shown);
  }

  private inView(id: string): boolean {
    return this.active() === id && !this.collapsed();
  }

  private isOpen(id: string): boolean {
    const panels = this.panels;
    switch (id) {
      case 'token-list':
        return panels.tokenListOpen();
      case 'layers':
        return panels.layersOpen();
      case 'initiative':
        return panels.fighting() && panels.trackerShown();
      case ACTIVE_SPELLS:
        return this.tableTurn.panelOpen();
      case DICE_PANEL:
        return this.tableDice.open();
      case LOG_PANEL:
        return this.tableLog.open();
      case ROLLS_PANEL:
        return this.tableRolls.open();
      case 'status':
        return panels.statusOpen() && !!this.store.selected();
      case 'dm-tools':
        return panels.gm() && panels.gmOpen();
      case 'stat-block':
        return panels.gm() && !!this.store.statBlockId();
      case 'tray':
        return !panels.gm() && panels.trayOpen() && panels.hasTray();
    }
    return false;
  }
}
