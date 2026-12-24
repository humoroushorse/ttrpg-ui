import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Cell, VTT_SYSTEM, VttArea, VttCellsPen, VttPoint, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { applyStroke, cellId, cellsOf, drawnShape, geometryOf, runsOf, shapeRules } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import type { DndVttNewArea } from '@ttrpg-ui/features/dnd/table-panels/ui';
import { TableAreaPicker } from './table-area-picker';
import { TableLinks } from './table-links';

const { AREA_KINDS, areaDescription } = DndVttModels.Areas;

interface Drawing {
  /** null: a new one */
  areaId: string | null;
  kind: DndVttModels.Areas.DndAreaKind;
  name: string;
  description: string | null;
  /** a new spell area's */
  casterCharacterId?: string;
  spellName?: string;
}

/** "row 4, column 7": counted from 1, as people say them */
const placeOf = (cell: Cell) => `row ${cell.y + 1}, column ${cell.x + 1}`;
const countOf = (count: number) => (count === 1 ? '1 cell' : `${count} cells`);

/**
 * Areas on the table page: what the map draws of them, their hover text, and drawing one, with the mouse (the
 * cells-draw tool's strokes) or the keyboard (the draw bar's cell cursor).
 */
@Injectable()
export class TableAreas {
  private readonly store = inject(DndVttTableStore);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly notifications = inject(SharedNotificationService);
  private readonly settings = inject(VttSettingsService);
  private readonly system = inject(VTT_SYSTEM);
  private readonly picker = inject(TableAreaPicker);
  private readonly links = inject(TableLinks);
  readonly drawing = signal<Drawing | null>(null);
  /** how the mouse and the keyboard draw: the brush, or a shape that marks or unmarks */
  readonly pen = signal<VttCellsPen>({ shape: 'brush', mark: true });
  private readonly marked = signal<ReadonlySet<string>>(new Set());
  private readonly cursor = signal<Cell | null>(null);
  /** the keyboard's shape: where Space started it, at the cursor's cell */
  private readonly shapeStart = signal<Cell | null>(null);
  /** the cells the keyboard's shape covers so far */
  private readonly shapeCells = computed(() => {
    const start = this.shapeStart();
    const cursor = this.cursor();
    return start && cursor ? this.cellsOfShape(start, cursor) : [];
  });
  private toolBefore: VttToolId = 'select';

  readonly count = computed(() => this.marked().size);
  readonly cursorLabel = computed(() => {
    const cell = this.cursor();
    if (!cell) return '';
    const place = `${placeOf(cell)}, ${this.marked().has(cellId(cell.x, cell.y)) ? 'marked' : 'not marked'}`;
    if (!this.shapeStart()) return place;
    return `${place}; the ${this.pen().shape} ${this.pen().mark ? 'marks' : 'unmarks'} ${countOf(this.shapeCells().length)}`;
  });

  /** the areas and scene link ends under the mouse, and where */
  readonly hover = signal<{ areaIds: string[]; client: VttPoint } | null>(null);
  readonly hoverText = computed(() => {
    const hover = this.hover();
    if (!hover) return null;
    const areas = this.store
      .areas()
      .filter((area) => hover.areaIds.includes(area.id))
      .map((a) => ({ id: a.id, name: a.name, description: areaDescription(a) }));
    const entries = [...areas, ...this.links.hoverEntries(hover.areaIds)];
    return entries.length ? { client: hover.client, areas: entries } : null;
  });

  /**
   * What the map draws: the areas the viewer keeps shown (Layers), one being redrawn as its drawing, the drawing,
   * and the keyboard's cursor
   */
  readonly mapAreas = computed<VttArea[]>(() => {
    const drawing = this.drawing();
    const { hidden, hiddenItems } = this.settings.layers();
    const pickedId = this.picker.pickedId();
    const movable = this.picker.movable();
    const out: VttArea[] = this.store
      .areas()
      .filter((area) => area.id !== drawing?.areaId && !hidden.includes(area.kind) && !hiddenItems.includes(area.id))
      .map((area) => ({
        id: area.id,
        runs: area.cells,
        tone: AREA_KINDS[area.kind].tone,
        muted: !area.active,
        name: area.name,
        description: areaDescription(area),
        selected: area.id === pickedId,
        canMove: movable.has(area.id),
      }));
    if (drawing) {
      out.push({ id: 'drawing', runs: runsOf(this.marked()), tone: 'primary' });
      const shape = this.shapeCells();
      if (shape.length) {
        const runs = runsOf(new Set(shape.map((c) => cellId(c.x, c.y))));
        out.push({ id: 'shape', runs, tone: this.pen().mark ? 'primary' : 'bad', muted: true });
      }
      const cell = this.cursor();
      if (cell) out.push({ id: 'cursor', runs: [[cell.y, cell.x, cell.x]], tone: 'primary', muted: true });
    }
    return out;
  });

  /** A player's own spell areas (characters they own, or drawn by them with no caster), which they change themselves */
  readonly ownSpellAreas = computed(() => {
    const mine = new Set(this.store.mine().map((c) => c.id));
    const userId = this.store.userId();
    return this.store.areas().filter((a) => DndVttModels.Areas.ownSpellArea(a, mine, userId));
  });

  /** Who a player's new spell area can be cast by: their own characters, when the table lets players draw them */
  readonly spellCasters = computed(() =>
    this.store.tableSettings().spell_areas === 'players'
      ? this.store.mine().map((c) => ({ id: c.id, name: c.name }))
      : [],
  );

  /** Difficult terrain the viewer knows of, which the measure and a drag's path price: hidden in Layers too */
  readonly terrain = computed(() =>
    this.store
      .areas()
      .filter((area) => area.active && area.difficult)
      .flatMap((area) => area.cells),
  );

  start(area: DndVttNewArea): void {
    this.begin({ areaId: null, ...area }, new Set());
  }

  redraw(areaId: string): void {
    const area = this.store.areas().find((a) => a.id === areaId);
    if (area)
      this.begin({ areaId, kind: area.kind, name: area.name, description: area.description }, cellsOf(area.cells));
  }

  /** a stroke of the cells-draw tool: its first cell decides whether it marks or unmarks */
  onStroke(cells: readonly Cell[]): void {
    this.marked.set(applyStroke(this.marked(), cells));
  }
  /** a shape of the cells-draw tool: every cell it covers marked, or unmarked */
  onShape(cells: readonly Cell[], mark: boolean): void {
    const next = new Set(this.marked());
    for (const cell of cells) {
      if (mark) next.add(cellId(cell.x, cell.y));
      else next.delete(cellId(cell.x, cell.y));
    }
    this.marked.set(next);
    void this.announcer.announce(`${mark ? 'Marked' : 'Unmarked'} ${countOf(cells.length)}`, 'polite');
  }
  setPen(pen: Partial<VttCellsPen>): void {
    this.pen.set({ ...this.pen(), ...pen });
    if (this.pen().shape === 'brush') this.shapeStart.set(null);
  }

  moveCursor(step: Cell, mark: boolean): void {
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
    // Shift marks as it moves with the brush; a shape is sized by the arrows instead
    if (mark && this.pen().shape === 'brush') this.marked.set(new Set(this.marked()).add(cellId(next.x, next.y)));
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }

  /** Space: the brush marks or unmarks the cell; a shape starts there, and the second Space puts it down */
  toggleCursor(): void {
    const cell = this.cursor();
    if (!cell) return;
    if (this.pen().shape !== 'brush') {
      if (this.shapeStart()) this.applyShape();
      else {
        this.shapeStart.set(cell);
        void this.announcer.announce(`The ${this.pen().shape} starts at ${placeOf(cell)}; arrows size it`, 'polite');
      }
      return;
    }
    this.marked.set(applyStroke(this.marked(), [cell]));
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }
  done(): void {
    const drawing = this.drawing();
    if (!drawing) return;
    // Enter puts down a shape being sized first
    if (this.shapeStart()) {
      this.applyShape();
      return;
    }
    if (!this.marked().size) {
      this.notifications.openSnackBar('Mark at least one cell, or cancel.', 'close', { duration: 5000 });
      return;
    }
    const cells = runsOf(this.marked());
    if (drawing.areaId) this.store.updateArea(drawing.areaId, { cells });
    else
      this.store.addArea(drawing.kind, drawing.name, cells, {
        description: drawing.description,
        caster_character_id: drawing.casterCharacterId,
        spell_name: drawing.spellName,
      });
    this.end();
  }

  /** Esc drops a shape being sized; with none, the drawing */
  cancel(): void {
    if (this.shapeStart()) {
      this.shapeStart.set(null);
      void this.announcer.announce('Shape dropped', 'polite');
      return;
    }
    this.end();
  }
  private applyShape(): void {
    const cells = this.shapeCells();
    this.shapeStart.set(null);
    this.onShape(cells, this.pen().mark);
  }
  /** the cells a shape from one whole cell to another covers, pressed as the mouse would be on each */
  private cellsOfShape(start: Cell, end: Cell): Cell[] {
    const scene = this.store.scene();
    const shape = this.pen().shape;
    if (!scene || shape === 'brush') return [];
    const rules = shapeRules(this.settings.measure(), this.system);
    const pressOn = (cell: Cell) => (rules.origin === 'corner' ? { ...cell } : { x: cell.x + 0.5, y: cell.y + 0.5 });
    return drawnShape(shape, pressOn(start), pressOn(end), false, geometryOf(scene), rules, scene).cells;
  }

  private begin(drawing: Drawing, marked: ReadonlySet<string>): void {
    const scene = this.store.scene();
    if (!scene) return;
    if (!this.drawing()) this.toolBefore = this.store.tool();
    this.drawing.set(drawing);
    this.marked.set(marked);
    const first = [...marked][0]?.split(',').map(Number);
    this.cursor.set(
      first
        ? { x: first[0], y: first[1] }
        : { x: Math.floor(scene.widthCells / 2), y: Math.floor(scene.heightCells / 2) },
    );
    this.store.setTool('cells-draw');
  }

  private end(): void {
    this.shapeStart.set(null);
    this.drawing.set(null);
    this.marked.set(new Set());
    this.cursor.set(null);
    this.store.setTool(this.toolBefore === 'cells-draw' ? 'select' : this.toolBefore);
  }
}
