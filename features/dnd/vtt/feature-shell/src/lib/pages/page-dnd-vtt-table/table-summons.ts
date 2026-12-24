import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Cell, VttArea, VttToken, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { cellId, runsOf } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { distanceFeet, DndVttTableStore, footprint } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import type { DndVttSummonView } from '@ttrpg-ui/features/dnd/table-panels/ui';
import { TableCasts } from './table-casts';

type Spell = DndVttModels.Summons.VttSpellSummons;
type Creature = DndVttModels.Summons.DndSummonCreature;

interface Summoning {
  /** null: a creature, with no spell */
  spell: Spell | null;
  /** the spell's range, for the ghost's warning */
  rangeFeet: number | null;
  option: number;
  current: Creature | null;
  /** put down this time, in order */
  placed: { creatureId: string; name: string }[];
  controllerId: string | null;
}

/** What the ghost at a spot covers, and why it isn't allowed, if it isn't */
export interface DndSummonPreview {
  cells: Cell[];
  /** its top-left */
  spot: Cell;
  label: string;
  warning: string | null;
}

/** The summon tool's id (VTT_TOOLS) */
export const SUMMON_TOOL: VttToolId = 'dnd-summon';
/** a long list gets a search */
const SEARCH_FROM = 10;
const placeOf = (cell: Cell) => `row ${Math.floor(cell.y) + 1}, column ${Math.floor(cell.x) + 1}`;

/**
 * Summoning (docs/vtt/lld-dnd.md, "Spells tab and cast areas"): a spell's creatures, or any creature, put down one at
 * a time as a character's summons, from the summon panel. The current creature follows the cursor (the summon tool,
 * table-summon.tool.ts) and stays current after each; "Next: 3 of 8" counts a spell's.
 */
@Injectable()
export class TableSummons {
  private readonly store = inject(DndVttTableStore);
  private readonly casts = inject(TableCasts);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly notifications = inject(SharedNotificationService);
  readonly summoning = signal<Summoning | null>(null);
  private readonly search = signal('');
  private readonly cursor = signal<Cell | null>(null);
  /** clears the summon tool's preview, as summoning ends without the pointer moving (Esc) */
  clearPreview: (() => void) | null = null;
  private toolBefore: VttToolId = 'select';

  private readonly option = computed(() => {
    const summoning = this.summoning();
    return summoning?.spell?.options[summoning.option] ?? null;
  });
  /** what the list offers: the spell option's creatures, or the catalog's search */
  private readonly creatures = computed<readonly Creature[]>(() => {
    const summoning = this.summoning();
    if (!summoning) return [];
    if (!summoning.spell) return this.store.summonCreatures();
    const name = this.search().trim().toLowerCase();
    const all = this.option()?.creatures ?? [];
    return name ? all.filter((c) => c.name.toLowerCase().includes(name)) : all;
  });
  /** the token cast from: its range is measured from it */
  private readonly caster = computed(() => this.casts.selectedCaster());
  private readonly progress = computed(() => {
    const summoning = this.summoning();
    const option = this.option();
    if (!summoning || !option) return null;
    return { next: summoning.placed.length + 1, count: option.count, upTo: option.up_to };
  });
  private readonly cursorPreview = computed(() => {
    const cell = this.cursor();
    return cell ? this.previewAt({ x: cell.x + 0.5, y: cell.y + 0.5 }) : null;
  });
  /** the keyboard's ghost, drawn as an area (the mouse's is the summon tool's preview) */
  readonly cursorArea = computed<VttArea | null>(() => {
    const preview = this.cursorPreview();
    if (!preview) return null;
    const runs = runsOf(new Set(preview.cells.map((c) => cellId(c.x, c.y))));
    return { id: 'summon', runs, tone: preview.warning ? 'bad' : 'primary', muted: true };
  });
  readonly cursorLabel = computed(() => {
    const cell = this.cursor();
    const preview = this.cursorPreview();
    return cell ? `${placeOf(cell)}${preview ? `; ${this.describe(preview)}` : ''}` : 'Arrow keys move the cursor';
  });
  /** what the summon panel shows */
  readonly view = computed<DndVttSummonView | null>(() => {
    const summoning = this.summoning();
    if (!summoning) return null;
    const { spell, placed } = summoning;
    const preview = this.cursorPreview();
    const gm = this.store.role() === 'gm';
    const controllers = (gm ? this.store.characters() : this.store.mine()).map((c) => ({ id: c.id, name: c.name }));
    return {
      title: spell ? spell.name : 'Summon a creature',
      spell: spell ? { name: spell.name, slug: spell.slug, source: spell.source_slug } : null,
      options: (spell?.options ?? []).map((o) => ({ index: o.index, label: o.label })),
      option: summoning.option,
      controlNote: this.option()?.control_note ?? null,
      rows: this.creatures().map((creature) => ({
        creature,
        placed: placed.filter((p) => p.creatureId === creature.id).map((p) => p.name),
      })),
      currentId: summoning.current?.id ?? null,
      progress: this.progress(),
      controllers,
      controllerId: summoning.controllerId,
      gm,
      label: preview ? this.describe(preview) : this.hint(),
      warning: !!preview?.warning,
      searchable: !spell || (this.option()?.creatures.length ?? 0) > SEARCH_FROM,
    };
  });

  constructor() {
    // another tool picked: summoning stops
    effect(() => {
      const tool = this.store.tool();
      if (tool !== SUMMON_TOOL && untracked(this.summoning)) untracked(() => this.end(false));
    });
  }

  /** The Spells tab's Summon: what the spell can summon; one creature alone goes straight on the cursor */
  start(spell: DndVttModels.Casts.DndCastSpell): void {
    this.store.loadSpellSummons(spell.id, (summons) => {
      if (!summons.options.length) {
        this.notifications
          .open({ message: `${spell.name} summons nothing the table can place yet.`, state: 'info' })
          .subscribe();
        return;
      }
      const [first] = summons.options;
      this.begin(summons, spell.range_feet, first.creatures.length === 1 ? first.creatures[0] : null);
    });
  }

  /** Summon a creature with no spell: the catalog's, searched by name; from the right-click menu, its cursor there */
  startCreature(at: Cell | null = null): void {
    this.store.searchSummonCreatures('');
    this.begin(null, null, null);
    if (at) this.cursor.set({ x: Math.floor(at.x), y: Math.floor(at.y) });
  }

  /** The frame's "<Name>'s summon": the character controlling a token, when it's another's */
  controllerName(token: VttToken<DndVttModels.Vtt.DndTokenData>): string | null {
    const controllerId = token.data.controllerCharacterId;
    if (!controllerId || token.data.characterId) return null;
    return this.store.characters().find((c) => c.id === controllerId)?.name ?? null;
  }

  /** DMs: a summon out of its summoner's control (Summon Greater Demon's failed save), hostile to everyone */
  breakFree(tokenId: string): void {
    const token = this.store.tokens().get(tokenId);
    if (!token) return;
    this.store.breakFree(tokenId);
    void this.announcer.announce(`${token.name || 'The summon'} breaks free`, 'polite');
  }

  setOption(option: number): void {
    const summoning = this.summoning();
    const chosen = summoning?.spell?.options[option];
    if (!summoning || !chosen) return;
    const current = chosen.creatures.length === 1 ? chosen.creatures[0] : null;
    this.summoning.set({ ...summoning, option, current });
  }

  pick(creatureId: string): void {
    const summoning = this.summoning();
    const current = this.creatures().find((c) => c.id === creatureId) ?? null;
    if (!summoning || !current) return;
    this.summoning.set({ ...summoning, current });
    void this.announcer.announce(`Placing ${current.name}`, 'polite');
  }

  setController(controllerId: string | null): void {
    const summoning = this.summoning();
    if (summoning) this.summoning.set({ ...summoning, controllerId });
  }

  setSearch(name: string): void {
    this.search.set(name);
    if (this.summoning() && !this.summoning()?.spell) this.store.searchSummonCreatures(name);
  }

  /** The current creature's ghost with the pointer at `at` (cells, fractions kept): centered on it */
  previewAt(at: Cell, creature = this.summoning()?.current ?? null, topLeft = false): DndSummonPreview | null {
    const scene = this.store.scene();
    const summoning = this.summoning();
    if (!scene || !summoning || !creature) return null;
    const size = DndVttModels.Monster.monsterSizeCells(creature.size);
    const whole = Math.max(size, 1);
    const spot = topLeft
      ? at
      : {
          x: Math.min(Math.max(Math.round(at.x - whole / 2), 0), scene.widthCells - whole),
          y: Math.min(Math.max(Math.round(at.y - whole / 2), 0), scene.heightCells - whole),
        };
    const cells: Cell[] = [];
    for (let y = spot.y; y < spot.y + whole; y++) for (let x = spot.x; x < spot.x + whole; x++) cells.push({ x, y });
    const covered = new Set(cells.map((c) => cellId(c.x, c.y)));
    let warning: string | null = null;
    const taken = [...this.store.tokens().values()].some((t) => footprint(t).some((cell) => covered.has(cell)));
    if (taken) warning = 'that square is taken';
    const caster = this.caster();
    if (!warning && caster && summoning.rangeFeet) {
      const footprintOf = { x: caster.cell.x, y: caster.cell.y, sizeCells: caster.sizeCells };
      const far = distanceFeet(footprintOf, { x: spot.x + whole / 2, y: spot.y + whole / 2 }, scene.gridDistance);
      if (far > summoning.rangeFeet) warning = `${far} ft away: out of range (${summoning.rangeFeet} ft)`;
    }
    const progress = this.progress();
    const counted = progress ? ` (${progress.next} of ${progress.count})` : '';
    return { cells, spot, label: `${this.nameFor(creature)}${counted}`, warning };
  }

  describe(preview: DndSummonPreview): string {
    return preview.warning ? `${preview.label}; ${preview.warning}` : `${preview.label}. ${this.hint()}`;
  }

  /**
   * Put one down with the pointer at `at`: the current creature, or the one dragged (its drop's top-left). Refused
   * while it isn't allowed and only what the rules allow is on.
   */
  place(at: Cell, creatureId?: string): void {
    const summoning = this.summoning();
    if (!summoning) return;
    const creature = creatureId ? this.creatures().find((c) => c.id === creatureId) : summoning.current;
    if (!creature) {
      void this.announcer.announce('Pick a creature first', 'assertive');
      return;
    }
    const preview = this.previewAt(at, creature, !!creatureId);
    if (!preview) return;
    if (preview.warning && this.casts.legalOnly()) {
      void this.announcer.announce(`Not allowed: ${preview.warning}`, 'assertive');
      return;
    }
    const name = this.nameFor(creature);
    const { spell, option, controllerId } = summoning;
    this.store.placeSummon(
      {
        monster_id: creature.id,
        controller_character_id: controllerId,
        x: preview.spot.x,
        y: preview.spot.y,
        name,
        ...(spell ? { spell_id: spell.spell_id, option } : {}),
      },
      () => this.placed(creature, name),
    );
  }

  /** A plain marker with only a name, controlled by the character picked (the tray's summons, as they were) */
  placeCustom(name: string, sizeCells: number): void {
    const controllerId = this.summoning()?.controllerId;
    if (!controllerId) {
      this.notifications.open({ message: 'Pick who controls it first.', state: 'info' }).subscribe();
      return;
    }
    this.store.summon({ name, controllerCharacterId: controllerId, sizeCells });
  }

  /** The panel's cell cursor: it starts on the caster, or the scene's middle */
  moveCursor(step: Cell): void {
    const scene = this.store.scene();
    if (!scene) return;
    const caster = this.caster();
    const cursor = this.cursor();
    const from = cursor ??
      caster?.cell ?? { x: Math.floor(scene.widthCells / 2), y: Math.floor(scene.heightCells / 2) };
    const next = cursor
      ? {
          x: Math.min(Math.max(from.x + step.x, 0), scene.widthCells - 1),
          y: Math.min(Math.max(from.y + step.y, 0), scene.heightCells - 1),
        }
      : { x: Math.floor(from.x), y: Math.floor(from.y) };
    this.cursor.set(next);
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }

  cursorPlace(): void {
    const cell = this.cursor();
    if (!cell) this.moveCursor({ x: 0, y: 0 });
    else this.place({ x: cell.x + 0.5, y: cell.y + 0.5 });
  }

  /** Esc from the map: summoning stops, keeping those put down */
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.defaultPrevented && this.summoning()) this.done();
  }

  done(): void {
    const summoning = this.summoning();
    const progress = this.progress();
    if (summoning && progress && summoning.placed.length < progress.count) {
      void this.announcer.announce(`Stopped at ${summoning.placed.length} of ${progress.count}`, 'polite');
    }
    this.end(true);
  }

  private placed(creature: Creature, name: string): void {
    const summoning = this.summoning();
    if (!summoning) return;
    const placed = [...summoning.placed, { creatureId: creature.id, name }];
    this.summoning.set({ ...summoning, placed });
    const option = this.option();
    void this.announcer.announce(`${name} put down`, 'polite');
    if (option && placed.length >= option.count) {
      void this.announcer.announce(`All ${option.count} put down`, 'polite');
      this.end(true);
    }
  }

  /** "Wolf 3" when it's one of several (a spell's 8, or one at a time with no spell); the spell's one alone plain */
  private nameFor(creature: Creature): string {
    const summoning = this.summoning();
    const option = this.option();
    if (summoning?.spell && option && option.count === 1) return creature.name;
    const before = (summoning?.placed ?? []).filter((p) => p.creatureId === creature.id).length;
    return `${creature.name} ${before + 1}`;
  }

  private hint(): string {
    return this.summoning()?.current ? 'Click the map to put it down' : 'Pick a creature, or drag one onto the map';
  }

  private begin(spell: Spell | null, rangeFeet: number | null, current: Creature | null): void {
    if (!this.summoning()) this.toolBefore = this.store.tool();
    const caster = this.caster();
    const own = caster?.data.characterId ?? caster?.data.controllerCharacterId ?? null;
    const gm = this.store.role() === 'gm';
    const controllerId = own ?? (gm ? null : (this.store.mine()[0]?.id ?? null));
    this.search.set('');
    this.cursor.set(null);
    this.summoning.set({ spell, rangeFeet, option: 0, current, placed: [], controllerId });
    this.store.setTool(SUMMON_TOOL);
  }

  private end(restoreTool: boolean): void {
    this.clearPreview?.();
    this.summoning.set(null);
    this.cursor.set(null);
    if (restoreTool && this.store.tool() === SUMMON_TOOL)
      this.store.setTool(this.toolBefore === SUMMON_TOOL ? 'select' : this.toolBefore);
  }
}
