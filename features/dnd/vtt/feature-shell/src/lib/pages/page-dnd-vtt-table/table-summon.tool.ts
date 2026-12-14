import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '@ttrpg-ui/shared/vtt/ui';
import { SUMMON_TOOL, TableSummons } from './table-summons';

/**
 * The creature being summoned on the cursor: its squares lit (red with a cross on a taken square or out of range),
 * and a click puts it down. TableSummons keeps what's summoned.
 */
class SummonTool implements VttToolHandler {
  constructor(
    private readonly ctx: VttToolContext,
    private readonly summons: TableSummons,
  ) {
    summons.clearPreview = () => ctx.preview.clear();
  }

  down(): void {
    // put down on release, as a click
  }

  move(pointer: VttToolPointer): void {
    this.hover(pointer);
  }

  up(pointer: VttToolPointer): void {
    this.summons.place(pointer.cells);
    if (this.summons.summoning()) this.hover(pointer);
    else this.ctx.preview.clear();
  }

  cancel(): void {
    this.ctx.preview.clear();
  }

  hover(pointer: VttToolPointer): void {
    this.ctx.setCursor('crosshair');
    const preview = this.summons.previewAt(pointer.cells);
    const scene = this.ctx.scene();
    if (!preview || !scene) {
      this.ctx.preview.clear();
      return;
    }
    const route = { kind: 'steps' as const, cells: preview.cells, straight: 0, diagonal: 0 };
    const last = preview.cells[preview.cells.length - 1];
    const labelAt = {
      x: scene.gridOffset.x + (last.x + 1) * scene.cellPx,
      y: scene.gridOffset.y + (last.y + 1) * scene.cellPx,
    };
    const extras = preview.warning ? { blocked: preview.cells, labelAt } : { labelAt };
    this.ctx.preview.show(route, preview.warning ? [] : preview.cells, [], this.summons.describe(preview), extras);
  }
}

/** The summon tool for VTT_TOOLS, putting down TableSummons' creatures */
export function summonTool(summons: TableSummons): VttToolFactory {
  return { id: SUMMON_TOOL, create: (ctx) => new SummonTool(ctx, summons) };
}
