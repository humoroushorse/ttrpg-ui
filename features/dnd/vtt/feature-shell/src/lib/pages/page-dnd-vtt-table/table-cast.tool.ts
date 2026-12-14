import { VttMeasureKind, VttShape } from '@ttrpg-ui/shared/vtt/models';
import { measureView, shapeRules } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '@ttrpg-ui/shared/vtt/ui';
import { CAST_TOOL, TableCasts } from './table-casts';

/** a cast's outline, as the measure of that kind draws it */
const MEASURE_OF: Readonly<Record<VttShape['kind'], VttMeasureKind>> = {
  line: 'ruler',
  circle: 'circle',
  cone: 'cone',
  square: 'square',
};
/** CSS pixels of wheel for one grid step of size: a trackpad sends many small ones */
const WHEEL_STEP_PX = 40;

/**
 * The spell's area on the cursor: its cells lit (red with a cross while it isn't allowed), its outline and what it
 * covers; a click puts it down. A line, cone or wall not cast from its caster starts at the pointer: Shift + wheel
 * turns it, or a press starts it and a drag points it (Cmd or Ctrl: any angle), and letting go puts it down. The wheel
 * resizes; Cmd or Ctrl with it zooms. TableCasts keeps the cast.
 */
class CastTool implements VttToolHandler {
  private wheelPx = 0;

  constructor(
    private readonly ctx: VttToolContext,
    private readonly casts: TableCasts,
  ) {
    casts.clearPreview = () => ctx.preview.clear();
  }

  down(pointer: VttToolPointer): void {
    // put down on release, so a drag can point it first
    this.casts.pressAt(pointer.cells);
    this.hover(pointer);
  }

  move(pointer: VttToolPointer): void {
    this.casts.aimAt(pointer.cells, pointer.mod);
    this.hover(pointer);
  }

  up(pointer: VttToolPointer): void {
    this.casts.release(pointer.cells);
    if (this.casts.casting()) this.hover(pointer);
    else this.ctx.preview.clear();
  }

  cancel(): void {
    this.ctx.preview.clear();
    this.casts.markGhost(null);
  }

  hover(pointer: VttToolPointer): void {
    this.ctx.setCursor('crosshair');
    const preview = this.casts.previewAt(pointer.cells);
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    this.casts.markGhost(preview);
    if (!preview || !scene || !geometry) {
      this.ctx.preview.clear();
      return;
    }
    const { system } = this.ctx;
    const rules = shapeRules(this.ctx.measure.settings(), system);
    const { shape, cells } = preview.ghost;
    const measure = { kind: MEASURE_OF[shape.kind], from: shape.from, to: shape.to };
    const view = measureView({ scene, geometry, system, terrain: this.ctx.terrain(), rules }, measure, {
      squares: false,
      outline: true,
    });
    const label = this.casts.describe(preview);
    const extras = preview.warning ? { ...view, blocked: cells } : view;
    // the marked tokens' squares show their side's tint (the area layer, under this one)
    const marked = new Set(preview.marked.flatMap((m) => m.tokenCells));
    const lit = cells.filter((c) => !marked.has(`${c.x},${c.y}`));
    this.ctx.preview.show(view.route, preview.warning ? [] : lit, view.line, label, extras);
  }

  wheel(pointer: VttToolPointer, deltaPx: number): boolean {
    if (pointer.mod || !this.casts.casting()) return false;
    this.wheelPx += deltaPx;
    const steps = Math.trunc(this.wheelPx / WHEEL_STEP_PX);
    if (steps) {
      this.wheelPx -= steps * WHEEL_STEP_PX;
      // Shift turns it (down: clockwise); otherwise up makes it bigger
      if (pointer.shift && this.casts.aimed()) this.casts.rotate(steps);
      else this.casts.resize(-steps);
      this.hover(pointer);
    }
    return true;
  }
}

/** The cast tool for VTT_TOOLS, putting down TableCasts' cast */
export function castTool(casts: TableCasts): VttToolFactory {
  return { id: CAST_TOOL, create: (ctx) => new CastTool(ctx, casts) };
}
