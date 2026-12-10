import { Cell, VttMeasure, VttMeasureKind, VttToken } from '@ttrpg-ui/shared/vtt/models';
import {
  measureOf,
  pathMap,
  pathMeasure,
  sameMeasure,
  shapeRules,
  VttPathMap,
  withWarnings,
} from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** the measures a token could move along: they light up what's in its way */
const MOVES: ReadonlySet<VttMeasureKind> = new Set(['squares', 'terrain', 'path']);
/** the measures that can turn on the way */
const WITH_STOPS: ReadonlySet<VttMeasureKind> = new Set(['squares', 'terrain', 'path', 'ruler']);

/** A path's search, set up once a drag: who's on it and what's in its way */
interface PathDrag {
  map: VttPathMap;
  mover: VttToken | null;
}

/**
 * Press and drag to measure with the measure tool picked (settings().kind): steps, steps over difficult terrain, the
 * cheapest path round what's in the way (pressed on a token, that token's), a ruler, a circle, a cone or a square.
 * Shapes start at a grid corner or the pressed cell's middle (shapeRules), and counted by moves grow in whole
 * squares; Cmd/Ctrl leaves the grid. Steps, a ruler and a path take stops on the way: a right-click or S while
 * dragging adds one where the measure ends then, Backspace drops the last. One measure at a time: a new one replaces the
 * last, and it goes when the pointer lets go unless it's sticky.
 */
class MeasureTool implements VttToolHandler {
  /** where it was pressed (cells, fractions kept); null between drags */
  private from: Cell | null = null;
  private measure: VttMeasure | null = null;
  private path: PathDrag | null = null;
  private stops: Cell[] = [];
  /** where the pointer was last, to redraw from when a stop goes */
  private pointer: VttToolPointer | null = null;
  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    this.from = pointer.cells;
    this.measure = null;
    this.stops = [];
    this.path = this.startPath(pointer);
    this.update(pointer);
  }

  move(pointer: VttToolPointer): void {
    if (this.from) this.update(pointer);
  }

  up(): void {
    if (!this.from) return;
    this.from = null;
    this.path = null;
    this.stops = [];
    if (this.ctx.measure.settings().sticky) this.ctx.emit.measure(this.measure, true);
    else this.set(null, true);
  }

  /** Esc, a second finger, another tool: the drag goes, with what it drew */
  cancel(): void {
    if (!this.from) return;
    this.from = null;
    this.path = null;
    this.stops = [];
    this.set(null, true);
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }

  addStop(pointer: VttToolPointer): void {
    const measure = this.measure;
    if (!this.from || !measure || !WITH_STOPS.has(measure.kind)) return;
    const last = this.stops.at(-1) ?? measure.from;
    if (last.x === measure.to.x && last.y === measure.to.y) return;
    this.stops = [...this.stops, { ...measure.to }];
    this.update(pointer);
  }

  /** mid-drag, Backspace is the measure's even with no stop left, so it never removes the selected token */
  removeStop(): boolean {
    if (!this.from) return false;
    if (!this.stops.length) return true;
    this.stops = this.stops.slice(0, -1);
    if (this.pointer) this.update(this.pointer);
    return true;
  }

  /** on a grid, a move's measure: the token pressed on, and the map of what's in its way, kept for the drag */
  private startPath(pointer: VttToolPointer): PathDrag | null {
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    if (!MOVES.has(this.ctx.measure.settings().kind) || !scene || !geometry?.snaps) return null;
    const mover = this.ctx.tokens.tokenAt(pointer.cells);
    const explain = this.ctx.measure.settings().explain;
    return { mover, map: pathMap(scene, this.ctx.tokens.all(), mover, this.ctx.system, this.ctx.terrain(), explain) };
  }

  private update(pointer: VttToolPointer): void {
    const geometry = this.ctx.geometry();
    if (!geometry || !this.from) return;
    this.pointer = pointer;
    const settings = this.ctx.measure.settings();
    const rules = shapeRules(settings, this.ctx.system);
    const stops = this.stops;
    const path = this.path;
    let measure: VttMeasure;
    if (path && settings.kind === 'path') {
      measure = pathMeasure(path.map, this.from, pointer.cells, path.mover, stops);
    } else {
      const plain = measureOf(settings.kind, this.from, pointer.cells, pointer.mod, geometry, rules);
      const stopped = stops.length ? { ...plain, stops } : plain;
      measure = path ? withWarnings(stopped, path.map, geometry) : stopped;
    }
    // the pointer moves hundreds of times; on the grid the measure changes a few
    if (!sameMeasure(measure, this.measure)) this.set(measure);
  }

  /** done: the drag ended */
  private set(measure: VttMeasure | null, done = false): void {
    this.measure = measure;
    this.ctx.measure.show(measure);
    this.ctx.emit.measure(measure, done);
  }
}

export const measureTool: VttToolFactory = { id: 'measure', create: (ctx) => new MeasureTool(ctx) };
