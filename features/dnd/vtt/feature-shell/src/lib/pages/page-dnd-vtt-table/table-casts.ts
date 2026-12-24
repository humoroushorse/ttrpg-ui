import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Cell, VTT_SYSTEM, VttArea, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { cellId, runsOf, shapeRules } from '@ttrpg-ui/shared/vtt/util';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import {
  bearingOf,
  castGhost,
  castOptions,
  castOrigin,
  distanceFeet,
  DndCastFootprint,
  DndCastGhost,
  DndVttTableStore,
  footprint,
  fromCaster,
  ghostMarks,
  pointed,
} from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import type { DndVttCastView } from '@ttrpg-ui/features/dnd/table-panels/ui';

type Spell = DndVttModels.Casts.DndCastSpellDetail;
type Option = DndVttModels.Casts.DndCastOption;

interface Casting {
  spell: Spell;
  options: Option[];
  option: number;
  sizeFeet: number;
  /** a cast placed before, being changed */
  areaId: string | null;
  /** its caster when it was placed; null: the token selected now */
  casterTokenId: string | null;
  /** a character's cast (spell.cast), or a waiting one's place (spell.place); null: a plain spell area */
  then: CastThen | null;
}
/** What putting a character's cast down sends: its spell.cast with the area, or a waiting cast's spell.place */
export type CastThen =
  { kind: 'cast'; cast: DndVttModels.Spells.DndSpellCast } | { kind: 'place'; activeSpellId: string };

type Side = DndVttModels.Casts.DndCastSide;

/** What the ghost at a spot covers, and why it isn't allowed, if it isn't */
export interface DndCastPreview {
  ghost: DndCastGhost;
  /** the tokens it would mark, and on which side, as the caster sees them */
  marked: { tokenCells: string[]; side: Side }[];
  label: string;
  /** too big or small, or out of range */
  warning: string | null;
}

/** The cast tool's id (VTT_TOOLS) */
export const CAST_TOOL: VttToolId = 'dnd-cast';
// kept through logout, like the table's view settings
const LEGAL_ONLY_KEY = 'dnd.vtt.cast-legal-only';
/** each side's tint on the squares of the tokens a ghost would mark */
const SIDE_TONE: Readonly<Record<Side, VttArea['tone']>> = { enemy: 'bad', ally: 'ok', neutral: 'warn' };
const SIDE_WORDS: Readonly<Record<Side, [string, string]>> = {
  enemy: ['enemy', 'enemies'],
  ally: ['ally', 'allies'],
  neutral: ['neutral', 'neutral'],
};
type SideCells = Readonly<Record<Side, readonly string[]>>;
const NO_MARKS: SideCells = { enemy: [], ally: [], neutral: [] };

/** "3 creatures: 2 enemies, 1 ally"; "no creatures" */
function affectedOf(marked: DndCastPreview['marked']): string {
  if (!marked.length) return 'no creatures';
  const parts = (['enemy', 'ally', 'neutral'] as const)
    .map((side) => [side, marked.filter((m) => m.side === side).length] as const)
    .filter(([, count]) => count)
    .map(([side, count]) => `${count} ${SIDE_WORDS[side][count === 1 ? 0 : 1]}`);
  return `${marked.length === 1 ? '1 creature' : `${marked.length} creatures`}: ${parts.join(', ')}`;
}

/** the squares of the tokens marked, by side */
function sideCells(marked: DndCastPreview['marked']): SideCells {
  const out = { enemy: [] as string[], ally: [] as string[], neutral: [] as string[] };
  for (const { tokenCells, side } of marked) out[side].push(...tokenCells);
  return out;
}

/** one turn of Shift + wheel, or of , and . */
const TURN = Math.PI / 12;
/** a drag shorter than this (cells) is a click */
const DRAG_CELLS = 0.3;
const placeOf = (cell: Cell) => `row ${Math.floor(cell.y) + 1}, column ${Math.floor(cell.x) + 1}`;

/**
 * Casting a spell's area (docs/vtt/lld-dnd.md, "Spells tab and cast areas"): its shape on the cursor (the cast tool,
 * table-cast.tool.ts) or the cast bar's cell cursor, sized and pointed, put down as a spell area cast from the token
 * selected; and changing one put down before.
 */
@Injectable()
export class TableCasts {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly system = inject(VTT_SYSTEM);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly notifications = inject(SharedNotificationService);
  private readonly storage = inject(SharedLocalStorageService);
  readonly casting = signal<Casting | null>(null);
  /**
   * Which way a line, cone or wall not cast from its caster points (radians from pointing right, clockwise), and where
   * a press that's aiming it by dragging started it
   */
  private readonly angle = signal(0);
  private readonly press = signal<Cell | null>(null);
  /** clears the cast tool's preview, as a cast ends without the pointer moving (Esc) */
  clearPreview: (() => void) | null = null;
  /** the cast bar's cell cursor, once its keys are used */
  private readonly cursor = signal<Cell | null>(null);
  readonly legalOnly = signal(this.storage.getPersistent<boolean>(LEGAL_ONLY_KEY) === true);
  /** the mouse's ghost's tokens, by side: set by the cast tool as it moves, only when they change */
  private readonly pointerMarks = signal<SideCells>(NO_MARKS);
  private pointerKey = '';
  private toolBefore: VttToolId = 'select';

  readonly option = computed(() => {
    const casting = this.casting();
    return casting ? (casting.options[casting.option] ?? null) : null;
  });
  /** who a new cast starts from: the token selected, for a player only one they play (they move it); null: no caster */
  readonly selectedCaster = computed(() => {
    const token = this.store.selectedTokens()[0] ?? null;
    return token && (this.store.role() === 'gm' || token.canMove) ? token : null;
  });
  readonly caster = computed(() => {
    const id = this.casting()?.casterTokenId;
    return (id ? this.store.tokens().get(id) : this.selectedCaster()) ?? null;
  });
  private readonly footprint = computed<DndCastFootprint | null>(() => {
    const caster = this.caster();
    return caster ? { x: caster.cell.x, y: caster.cell.y, sizeCells: caster.sizeCells } : null;
  });
  /** the size's limits and step, in feet */
  private readonly bounds = computed(() => {
    const option = this.option();
    const step = this.store.scene()?.gridDistance ?? 5;
    if (!option) return { min: step, max: step, step };
    return { min: option.resizable ? Math.max(option.minFeet, step) : option.sizeFeet, max: option.sizeFeet, step };
  });
  private readonly cursorPreview = computed(() => {
    const cell = this.cursor();
    return cell ? this.previewAt({ x: cell.x + 0.5, y: cell.y + 0.5 }) : null;
  });
  /** what the cast bar shows */
  readonly view = computed<DndVttCastView | null>(() => {
    const casting = this.casting();
    if (!casting) return null;
    const { min, max, step } = this.bounds();
    const preview = this.cursorPreview();
    return {
      spellName: casting.spell.name,
      options: casting.options,
      option: casting.option,
      sizeFeet: casting.sizeFeet,
      minFeet: min,
      maxFeet: max,
      stepFeet: step,
      resizable: !!this.option()?.resizable,
      casterName: this.caster()?.name || (this.caster() ? 'a token' : null),
      casterHint: this.store.role() === 'gm' ? 'a token' : 'one of your tokens',
      label: preview ? this.describe(preview) : this.hint(),
      warning: !!preview?.warning,
      editing: casting.areaId !== null,
    };
  });
  readonly cursorLabel = computed(() => {
    const cell = this.cursor();
    const preview = this.cursorPreview();
    return cell ? `${placeOf(cell)}${preview ? `; ${this.describe(preview)}` : ''}` : 'Arrow keys move the cursor';
  });
  /** the keyboard's ghost, drawn as an area (the mouse's is the cast tool's preview) */
  readonly cursorArea = computed<VttArea | null>(() => {
    const preview = this.cursorPreview();
    if (!preview) return null;
    const marked = new Set(preview.marked.flatMap((m) => m.tokenCells));
    const cells = preview.ghost.cells.map((c) => cellId(c.x, c.y)).filter((id) => !marked.has(id));
    if (!cells.length) return null;
    return { id: 'cast', runs: runsOf(new Set(cells)), tone: preview.warning ? 'bad' : 'primary', muted: true };
  });

  /** the squares of the tokens the ghost would mark, tinted by their side as the caster sees them */
  readonly markAreas = computed<VttArea[]>(() => {
    if (!this.casting()) return [];
    const cursor = this.cursorPreview();
    const marks = cursor ? sideCells(cursor.marked) : this.pointerMarks();
    return (Object.keys(marks) as Side[])
      .filter((side) => marks[side].length)
      .map((side) => ({ id: `cast-${side}`, runs: runsOf(new Set(marks[side])), tone: SIDE_TONE[side] }));
  });

  constructor() {
    // another tool picked: the cast in hand is dropped
    effect(() => {
      const tool = this.store.tool();
      if (tool !== CAST_TOOL && untracked(this.casting)) untracked(() => this.end(false));
    });
  }

  /** The ghost with the pointer at `at` (cells, fractions kept); null when there's nothing to draw */
  previewAt(at: Cell): DndCastPreview | null {
    const casting = this.casting();
    const option = this.option();
    const scene = this.store.scene();
    if (!casting || !option?.drawable || !scene) return null;
    const rules = shapeRules(this.settings.measure(), this.system);
    const caster = this.footprint();
    const aim = { origin: this.press(), angle: this.angle() };
    const ghost = castGhost(option, casting.sizeFeet, at, caster, aim, scene, rules);
    const { min, max } = this.bounds();
    const range = casting.spell.range_feet;
    let warning: string | null = null;
    if (casting.sizeFeet > max) warning = `${casting.sizeFeet} ft: the most is ${max} ft`;
    else if (casting.sizeFeet < min) warning = `${casting.sizeFeet} ft: the least is ${min} ft`;
    else if (caster && range && !fromCaster(option, caster)) {
      const far = distanceFeet(caster, ghost.origin, scene.gridDistance);
      if (far > range) warning = `${far} ft away: out of range (${range} ft)`;
    }
    const cells = ghost.cells.length === 1 ? '1 cell' : `${ghost.cells.length} cells`;
    const covered = new Set(ghost.cells.map((c) => cellId(c.x, c.y)));
    const marked = ghostMarks(this.store.tokens(), covered, this.caster(), option.excludes).map(({ token, side }) => ({
      tokenCells: footprint(token),
      side,
    }));
    const toward = ghost.toward;
    const pointing =
      pointed(option) && toward
        ? `, pointing ${bearingOf(Math.atan2(toward.y - ghost.origin.y, toward.x - ghost.origin.x))}`
        : '';
    return {
      ghost,
      marked,
      label: `${casting.sizeFeet}-ft ${option.shape}${pointing}, ${cells}; ${affectedOf(marked)}`,
      warning,
    };
  }

  /** The cast tool's ghost moved (null: it's gone): the tokens it would mark, tinted */
  markGhost(preview: DndCastPreview | null): void {
    const marks = preview ? sideCells(preview.marked) : NO_MARKS;
    const key = `${marks.enemy.join(';')}|${marks.ally.join(';')}|${marks.neutral.join(';')}`;
    if (key === this.pointerKey) return;
    this.pointerKey = key;
    this.pointerMarks.set(marks);
  }

  describe(preview: DndCastPreview): string {
    return preview.warning ? `${preview.label}; ${preview.warning}` : `${preview.label}. ${this.hint()}`;
  }

  /** The Spells tab's Cast: its VTT block read, then its first shape that can be drawn on the cursor */
  start(spell: DndVttModels.Casts.DndCastSpell): void {
    this.store.loadCastSpell(spell.id, (detail) => this.begin(detail, null, null, null));
  }

  /** A character's cast going on the map, from its token (null: the one selected): sent once it's put down */
  startFor(spellId: string, casterTokenId: string | null, then: CastThen): void {
    this.store.loadCastSpell(spellId, (detail) => this.begin(detail, null, null, casterTokenId, then));
  }
  /** A cast put down before, picked up again (right-click, or Enter on it with the Areas tool) */
  edit(area: DndVttModels.Areas.VttAreaSchema): void {
    const shape = area.shape;
    if (!area.spell_id || !shape) return;
    this.store.loadCastSpell(area.spell_id, (detail) =>
      this.begin(detail, area.id, shape, area.caster_token_id ?? null),
    );
  }

  setOption(option: number): void {
    const casting = this.casting();
    const chosen = casting?.options[option];
    if (!casting || !chosen) return;
    this.press.set(null);
    this.casting.set({ ...casting, option, sizeFeet: chosen.sizeFeet });
  }

  setSize(feet: number): void {
    const casting = this.casting();
    if (!casting) return;
    const { min, max } = this.bounds();
    const size = this.legalOnly() ? Math.min(Math.max(feet, min), max) : Math.max(feet, 1);
    this.casting.set({ ...casting, sizeFeet: size });
    void this.announcer.announce(`${size} feet`, 'polite');
  }

  /** One grid step bigger or smaller */
  resize(steps: number): void {
    const casting = this.casting();
    if (casting) this.setSize(casting.sizeFeet + steps * this.bounds().step);
  }

  /** Whether it's aimed by its angle: a line, cone or wall that doesn't start on its caster */
  aimed(): boolean {
    const option = this.option();
    return !!option && pointed(option) && !fromCaster(option, this.footprint());
  }

  /** Shift + wheel, or , and .: a turn of 15° each (clockwise for more) */
  rotate(turns: number): void {
    if (!this.aimed()) return;
    this.angle.set(this.angle() + turns * TURN);
    void this.announcer.announce(`Pointing ${bearingOf(this.angle())}`, 'polite');
  }

  /** A press on the map: a shape aimed by its angle starts there, and a drag points it */
  pressAt(at: Cell): void {
    if (this.aimed()) this.press.set(castOrigin(at, shapeRules(this.settings.measure(), this.system)));
  }

  /** Dragging from the press: the shape points at the pointer, in 15° steps unless `free` (Cmd or Ctrl) */
  aimAt(at: Cell, free: boolean): void {
    const from = this.press();
    if (!from || Math.hypot(at.x - from.x, at.y - from.y) < DRAG_CELLS) return;
    const angle = Math.atan2(at.y - from.y, at.x - from.x);
    this.angle.set(free ? angle : Math.round(angle / TURN) * TURN);
  }

  /** Letting go: put down from where it was pressed, pointing as it was dragged (a click: as it points) */
  release(at: Cell): void {
    this.place(at);
    this.press.set(null);
  }

  setLegalOnly(legalOnly: boolean): void {
    this.storage.setPersistent(LEGAL_ONLY_KEY, legalOnly);
    this.legalOnly.set(legalOnly);
    if (legalOnly && this.casting()) this.resize(0);
  }

  /** Put it down with the pointer at `at`; refused while it isn't allowed and only what the rules allow is on */
  place(at: Cell): void {
    const casting = this.casting();
    const option = this.option();
    const preview = this.previewAt(at);
    if (!casting || !option || !preview) return;
    if (preview.warning && this.legalOnly()) {
      void this.announcer.announce(`Not allowed: ${preview.warning}`, 'assertive');
      return;
    }
    if (!preview.ghost.cells.length) return;
    const cells = runsOf(new Set(preview.ghost.cells.map((c) => cellId(c.x, c.y))));
    const caster = this.caster();
    const { origin, toward } = preview.ghost;
    const shape: DndVttModels.Areas.DndCastShape = {
      kind: option.shape,
      option: option.index,
      origin: [origin.x, origin.y],
      ...(toward ? { toward: [toward.x, toward.y] as [number, number] } : {}),
      size_feet: casting.sizeFeet,
      ...(option.widthFeet ? { width_feet: option.widthFeet } : {}),
      ...(option.excludes.length ? { excludes: option.excludes } : {}),
    };
    const follows = option.follows && !!caster && fromCaster(option, this.footprint());
    const then = casting.then;
    if (then) {
      const area = { cells, shape, caster_token_id: caster?.id ?? null, follows_caster: follows };
      if (then.kind === 'cast') this.store.castSpell({ ...then.cast, area });
      else this.store.placeSpell(then.activeSpellId, area);
    } else if (casting.areaId) {
      this.store.updateArea(casting.areaId, {
        cells,
        shape,
        caster_token_id: caster?.id ?? null,
        follows_caster: follows,
      });
    } else {
      const name = caster ? `${casting.spell.name} (${caster.name || 'a token'})` : casting.spell.name;
      this.store.addArea('spell', name, cells, {
        spell_id: casting.spell.id,
        spell_name: casting.spell.name,
        ...(caster ? { caster_token_id: caster.id } : {}),
        shape,
        follows_caster: follows,
      });
    }
    void this.announcer.announce(`${casting.spell.name} put down: ${preview.label}`, 'polite');
    this.end(true);
  }

  /** The cast bar's cell cursor: it starts on the caster, or the scene's middle */
  moveCursor(step: Cell): void {
    const scene = this.store.scene();
    if (!scene) return;
    const caster = this.caster();
    const from =
      this.cursor() ??
      (caster ? caster.cell : { x: Math.floor(scene.widthCells / 2), y: Math.floor(scene.heightCells / 2) });
    const next = this.cursor()
      ? {
          x: Math.min(Math.max(from.x + step.x, 0), scene.widthCells - 1),
          y: Math.min(Math.max(from.y + step.y, 0), scene.heightCells - 1),
        }
      : { x: Math.floor(from.x), y: Math.floor(from.y) };
    this.cursor.set(next);
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }

  /** Space or Enter at the cursor: put it down there */
  cursorPlace(): void {
    const cell = this.cursor();
    if (!cell) {
      this.moveCursor({ x: 0, y: 0 });
      return;
    }
    this.place({ x: cell.x + 0.5, y: cell.y + 0.5 });
  }

  /** Esc from the map: the cast in hand is dropped */
  onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || !this.casting()) return;
    this.cancel();
  }

  cancel(): void {
    this.end(true);
  }

  private hint(): string {
    if (!this.option()) return '';
    return this.aimed()
      ? 'Shift + wheel turns it, or drag from where it starts; click to put it down'
      : 'Click to put it down';
  }

  private begin(
    spell: Spell,
    areaId: string | null,
    shape: DndVttModels.Areas.DndCastShape | null,
    casterTokenId: string | null,
    then: CastThen | null = null,
  ): void {
    const options = castOptions(spell.vtt);
    const option = shape ? Math.min(shape.option, options.length - 1) : options.findIndex((o) => o.drawable);
    if (option < 0) {
      this.notifications
        .open({ message: `${spell.name} has no area that can be drawn yet.`, state: 'info' })
        .subscribe();
      return;
    }
    if (!this.casting()) this.toolBefore = this.store.tool();
    this.press.set(null);
    this.cursor.set(null);
    // a cast picked up again points as it did
    const toward = shape?.toward;
    this.angle.set(shape && toward ? Math.atan2(toward[1] - shape.origin[1], toward[0] - shape.origin[0]) : 0);
    this.casting.set({
      spell,
      options,
      option,
      sizeFeet: shape?.size_feet ?? options[option].sizeFeet,
      areaId,
      casterTokenId,
      then,
    });
    this.store.setTool(CAST_TOOL);
  }

  private end(restoreTool: boolean): void {
    this.markGhost(null);
    this.clearPreview?.();
    this.casting.set(null);
    this.press.set(null);
    this.cursor.set(null);
    if (restoreTool && this.store.tool() === CAST_TOOL)
      this.store.setTool(this.toolBefore === CAST_TOOL ? 'select' : this.toolBefore);
  }
}
