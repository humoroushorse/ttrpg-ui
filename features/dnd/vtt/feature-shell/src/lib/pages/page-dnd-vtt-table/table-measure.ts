import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  Cell,
  VTT_SYSTEM,
  VttArea,
  VttMeasure,
  VttMeasureKind,
  VttMeasureSettings,
  VttShapeOrigin,
} from '@ttrpg-ui/shared/vtt/models';
import {
  cellsOf,
  geometryOf,
  measureOf,
  measureView,
  pathEnd,
  pathMap,
  pathMeasure,
  shapeRules,
  withWarnings,
} from '@ttrpg-ui/shared/vtt/util';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableAreas } from './table-areas';
/** the measures that can turn on the way */
const WITH_STOPS: ReadonlySet<VttMeasureKind> = new Set(['squares', 'terrain', 'path', 'ruler']);
/** "row 4, column 7": counted from 1, as people say them */
const placeOf = (cell: Cell) => `row ${cell.y + 1}, column ${cell.x + 1}`;
/** where a press on a whole cell would be: its top-left corner for shapes from a corner, else its middle */
const pressOn = (cell: Cell, origin: VttShapeOrigin): Cell =>
  origin === 'corner' ? { ...cell } : { x: cell.x + 0.5, y: cell.y + 0.5 };
/**
 * The viewer's own measure: drawn with the measure tool (the canvas's measureChange) or the measure bar's keyboard
 * cell cursor. One at a time; Clear and Esc take it away, and so does another scene.
 */
@Injectable()
export class TableMeasure {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly areas = inject(TableAreas);
  private readonly system = inject(VTT_SYSTEM);
  private readonly announcer = inject(LiveAnnouncer);
  readonly own = signal<VttMeasure | null>(null);
  /** the keyboard's cursor while the measure bar's cursor has focus, and where its measure starts */
  private readonly cursor = signal<Cell | null>(null);
  private readonly anchor = signal<Cell | null>(null);
  /** the keyboard measure's stops, as the cursor's cells */
  private readonly stops = signal<readonly Cell[]>([]);
  private readonly terrain = computed(() => cellsOf(this.areas.terrain()));
  private readonly rules = computed(() => shapeRules(this.settings.measure(), this.system));
  /** "20 ft", "15 ft cone" */
  private readonly label = computed(() => this.labelOf(this.own()));
  /** the viewer's own is on the server for the others (shown, kept) */
  private kept = false;
  /** who else sees the viewer's measure; null: only they do */
  private readonly shownTo = computed(() => {
    const share = this.settings.measure().share;
    return share === 'self' ? null : share;
  });
  /** "row 4, column 7, 20 ft" */
  readonly cursorLabel = computed(() => {
    const cell = this.cursor();
    if (!cell) return '';
    const label = this.anchor() ? this.label() : '';
    return label ? `${placeOf(cell)}, ${label}` : placeOf(cell);
  });
  /** what the map draws of the cursor */
  readonly cursorArea = computed<VttArea | null>(() => {
    const cell = this.cursor();
    return cell ? { id: 'measure-cursor', runs: [[cell.y, cell.x, cell.x]], tone: 'primary', muted: true } : null;
  });
  constructor() {
    let sceneId: string | null = null;
    effect(() => {
      const id = this.store.scene()?.id ?? null;
      untracked(() => {
        if (id !== sceneId) this.drop();
        sceneId = id;
      });
    });
    // theirs from before a reload, still kept for everyone
    effect(() => {
      const loaded = this.store.ownLoaded();
      if (!loaded) return;
      untracked(() => {
        if (this.own()) return;
        this.own.set(loaded);
        this.kept = true;
      });
    });
    // a DM took the viewer's away
    effect(() => {
      if (!this.store.ownCleared()) return;
      untracked(() => {
        if (!this.kept) return;
        this.kept = false;
        this.anchor.set(null);
        this.stops.set([]);
        this.own.set(null);
        void this.announcer.announce('A DM cleared your measure', 'polite');
      });
    });
    // someone else's kept: said, not each step of a drag
    effect(() => {
      const shown = this.store.lastShown();
      if (shown)
        untracked(() => void this.announcer.announce(`${shown.name} measured ${this.labelOf(shown)}`, 'polite'));
    });
  }
  /**
   * The measure tool drew one, or let it go; done: the drag ended. Shown to everyone, a drag goes out live, and kept
   * (the pin) it's saved; a new drag replaces the one kept
   */
  onChange(measure: VttMeasure | null, done: boolean): void {
    this.anchor.set(null);
    this.stops.set([]);
    this.own.set(measure);
    const shownTo = this.shownTo();
    if (!shownTo) return;
    if (!done) {
      if (this.kept) this.store.clearMeasure();
      this.kept = false;
      if (measure) this.store.dragMeasure(measure, shownTo);
    } else if (measure) {
      this.store.showMeasure(measure, shownTo);
      this.kept = true;
    } else {
      this.store.dragMeasure(null, shownTo);
    }
  }
  setSettings(changes: Partial<VttMeasureSettings>): void {
    this.settings.setMeasure(changes);
    // the keyboard's measure follows a new kind or rule
    if (this.anchor()) this.measureTo(this.cursor());
    const own = this.own();
    if (changes.share === 'self' && this.kept) this.unshare();
    else if (
      changes.share &&
      changes.share !== 'self' &&
      own &&
      (this.kept || this.settings.measure().sticky || this.anchor())
    )
      this.share(own);
  }
  clear(): void {
    const had = !!this.own();
    this.drop();
    if (had) void this.announcer.announce('Measure cleared', 'polite');
  }
  /** a DM's: someone else's measure taken away */
  clearOther(userId: string): void {
    this.store.clearMeasure(userId);
  }
  /** a DM's: every measure on the scene taken away, theirs too */
  clearEveryone(): void {
    for (const measure of this.store.measures()) if (!measure.live) this.store.clearMeasure(measure.userId);
    this.clear();
  }
  /** Esc on the map while measuring takes a sticky measure away too */
  onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || this.store.tool() !== 'measure') return;
    this.clear();
  }
  /** the cursor starts on the selected token, or the middle of the scene */
  focusCursor(): void {
    const scene = this.store.scene();
    if (!scene || this.cursor()) return;
    const token = this.store.selected();
    this.cursor.set(
      token && token.sceneId === scene.id
        ? { ...token.cell }
        : { x: Math.floor(scene.widthCells / 2), y: Math.floor(scene.heightCells / 2) },
    );
  }
  /** a keyboard measure goes with the cursor unless it's sticky */
  blurCursor(): void {
    this.cursor.set(null);
    if (this.anchor() && !this.settings.measure().sticky) this.drop();
    this.anchor.set(null);
    this.stops.set([]);
  }
  moveCursor(step: Cell): void {
    const scene = this.store.scene();
    const cell = this.cursor();
    if (!scene || !cell) return;
    const next = {
      x: Math.min(Math.max(cell.x + step.x, 0), scene.widthCells - 1),
      y: Math.min(Math.max(cell.y + step.y, 0), scene.heightCells - 1),
    };
    if (next.x === cell.x && next.y === cell.y) {
      void this.announcer.announce('At the edge of the scene', 'assertive');
      return;
    }
    this.cursor.set(next);
    if (this.anchor()) this.measureTo(next);
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }
  /** Space: a new measure from the cursor, or with one going (steps, a ruler, a path), a stop there */
  startHere(): void {
    const cell = this.cursor();
    if (!cell) return;
    const anchor = this.anchor();
    if (anchor && WITH_STOPS.has(this.settings.measure().kind)) {
      const last = this.stops().at(-1) ?? anchor;
      if (last.x === cell.x && last.y === cell.y) return;
      this.stops.set([...this.stops(), cell]);
      this.measureTo(cell);
      void this.announcer.announce(`Stop at ${placeOf(cell)}, ${this.label()}`, 'polite');
      return;
    }
    this.anchor.set(cell);
    this.stops.set([]);
    this.measureTo(cell);
    void this.announcer.announce(`Measuring from ${placeOf(cell)}`, 'polite');
  }
  /** Backspace: the last stop taken away */
  removeStop(): void {
    if (!this.stops().length) return;
    this.stops.set(this.stops().slice(0, -1));
    this.measureTo(this.cursor());
    void this.announcer.announce(`Stop removed, ${this.label()}`, 'polite');
  }
  private measureTo(cell: Cell | null): void {
    const scene = this.store.scene();
    const anchor = this.anchor();
    if (!scene || !cell || !anchor) return;
    const kind = this.settings.measure().kind;
    const rules = this.rules();
    const geometry = geometryOf(scene);
    // the token under the cursor where it started, and what's in its way
    const start = { x: anchor.x + 0.5, y: anchor.y + 0.5 };
    const tokens = [...this.store.tokens().values()].filter((t) => t.sceneId === scene.id);
    const mover = tokens.find((t) => geometry.covers(t.cell, t.sizeCells, start)) ?? null;
    const explain = this.settings.measure().explain;
    const map = geometry.snaps ? pathMap(scene, tokens, mover, this.system, this.terrain(), explain) : null;
    if (kind === 'path' && map) {
      const middle = (at: Cell) => ({ x: at.x + 0.5, y: at.y + 0.5 });
      const stops = this.stops().map((stop) => pathEnd(map, start, middle(stop), mover));
      this.own.set(pathMeasure(map, start, middle(cell), mover, stops));
      this.shareKeyboard();
      return;
    }
    const from = pressOn(anchor, rules.origin);
    const to = (at: Cell) => measureOf(kind, from, pressOn(at, rules.origin), false, geometry, rules);
    const measure = to(cell);
    const stops = WITH_STOPS.has(kind) ? this.stops().map((stop) => to(stop).to) : [];
    const stopped = stops.length ? { ...measure, stops } : measure;
    this.own.set(map ? withWarnings(stopped, map, geometry) : stopped);
    this.shareKeyboard();
  }
  /** the keyboard's measure, shown to others, is kept at each step: a step is a key press, not a drag's flood */
  private shareKeyboard(): void {
    const own = this.own();
    if (own && this.shownTo()) this.share(own);
  }
  private share(measure: VttMeasure): void {
    const shownTo = this.shownTo();
    if (!shownTo) return;
    this.store.showMeasure(measure, shownTo);
    this.kept = true;
  }
  private unshare(): void {
    this.store.clearMeasure();
    this.kept = false;
  }
  private labelOf(measure: VttMeasure | null): string {
    const scene = this.store.scene();
    if (!measure || !scene) return '';
    const ctx = {
      scene,
      geometry: geometryOf(scene),
      system: this.system,
      terrain: this.terrain(),
      rules: this.rules(),
    };
    return measureView(ctx, measure, this.settings.measure()).label;
  }
  private drop(): void {
    if (this.kept) this.unshare();
    this.anchor.set(null);
    this.stops.set([]);
    this.own.set(null);
  }
}
