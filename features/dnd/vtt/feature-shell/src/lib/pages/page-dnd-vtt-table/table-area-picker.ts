import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Cell, VttAreaMode, VttCellRun } from '@ttrpg-ui/shared/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

const { AREA_KINDS } = DndVttModels.Areas;

/** "2 right, 1 up" */
function describeDelta(dx: number, dy: number): string {
  const parts = [
    dx ? `${Math.abs(dx)} ${dx > 0 ? 'right' : 'left'}` : '',
    dy ? `${Math.abs(dy)} ${dy > 0 ? 'down' : 'up'}` : '',
  ];
  return parts.filter(Boolean).join(', ');
}

/**
 * The Areas tool on the table page: which area is picked, whether a press picks or drags, and moving one, by the
 * tool's drag or the bar's arrows. DMs move any area; players their own spell areas, as they redraw them.
 */
@Injectable()
export class TableAreaPicker {
  private readonly store = inject(DndVttTableStore);
  private readonly announcer = inject(LiveAnnouncer);
  readonly mode = signal<VttAreaMode>('select');
  readonly pickedId = signal<string | null>(null);
  readonly picked = computed(() => this.store.areas().find((a) => a.id === this.pickedId()) ?? null);
  /** the areas the viewer may move */
  readonly movable = computed<ReadonlySet<string>>(() => {
    const areas = this.store.areas();
    if (this.store.role() === 'gm') return new Set(areas.map((a) => a.id));
    const mine = new Set(this.store.mine().map((c) => c.id));
    return new Set(
      areas
        .filter((a) => a.kind === 'spell' && a.caster_character_id && mine.has(a.caster_character_id))
        .map((a) => a.id),
    );
  });
  /** whether the viewer gets the Areas tool: DMs, and players with spell areas of their own */
  readonly offered = computed(() => this.store.role() === 'gm' || this.movable().size > 0);
  /** "Rubble, difficult terrain", and when the viewer can't move it, that */
  readonly pickedLabel = computed(() => {
    const area = this.picked();
    if (!area) return '';
    const kind = AREA_KINDS[area.kind].label.toLowerCase();
    const label = area.name.toLowerCase() === kind ? area.name : `${area.name}, ${kind}`;
    return this.movable().has(area.id) ? label : `${label} (you can't move it)`;
  });

  constructor() {
    // off the Areas tool, nothing is picked: its outline would linger
    effect(() => {
      if (this.store.tool() !== 'areas') untracked(() => this.pickedId.set(null));
    });
    // gone (removed, or out of view): not picked
    effect(() => {
      if (this.pickedId() && !this.picked()) untracked(() => this.pickedId.set(null));
    });
  }

  pick(areaId: string | null): void {
    this.pickedId.set(areaId);
    const label = this.pickedLabel();
    void this.announcer.announce(label ? `${label} picked` : 'No area picked', 'polite');
  }

  /** Space in the bar: the next area on the scene, in the order drawn; Shift: the one before */
  pickNext(direction: 1 | -1): void {
    const areas = this.store.areas();
    if (!areas.length) {
      void this.announcer.announce('No areas on this scene', 'polite');
      return;
    }
    const at = areas.findIndex((a) => a.id === this.pickedId());
    const next = at < 0 ? (direction > 0 ? 0 : areas.length - 1) : (at + direction + areas.length) % areas.length;
    this.pick(areas[next].id);
  }

  /** The bar's arrows: the picked area a cell that way */
  movePicked(step: Cell): void {
    const area = this.picked();
    if (!area) {
      void this.announcer.announce('Pick an area first: Space picks the next one', 'polite');
      return;
    }
    this.move(area.id, step.x, step.y);
  }

  /** The tool's drag, or an arrow: the area's cells slid, kept on the scene */
  move(areaId: string, dx: number, dy: number): void {
    const area = this.store.areas().find((a) => a.id === areaId);
    const scene = this.store.scene();
    if (!area || !scene) return;
    if (!this.movable().has(area.id)) {
      void this.announcer.announce(`You can't move ${area.name}`, 'assertive');
      return;
    }
    const ys = area.cells.map(([y]) => y);
    const kept = {
      x: Math.min(
        Math.max(dx, -Math.min(...area.cells.map(([, from]) => from))),
        scene.widthCells - 1 - Math.max(...area.cells.map(([, , to]) => to)),
      ),
      y: Math.min(Math.max(dy, -Math.min(...ys)), scene.heightCells - 1 - Math.max(...ys)),
    };
    if (!kept.x && !kept.y) {
      void this.announcer.announce(`${area.name} is at the edge of the scene`, 'assertive');
      return;
    }
    const cells = area.cells.map(([y, from, to]): VttCellRun => [y + kept.y, from + kept.x, to + kept.x]);
    this.store.moveArea(area.id, cells);
    void this.announcer.announce(`${area.name} moved ${describeDelta(kept.x, kept.y)}`, 'polite');
  }
}
