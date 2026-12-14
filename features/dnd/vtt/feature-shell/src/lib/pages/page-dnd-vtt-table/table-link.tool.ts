import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '@ttrpg-ui/shared/vtt/ui';
import { LINK_TOOL, TableLinks } from './table-links';

/**
 * A scene link's end on the cursor: its tile lit (red with a cross when another link's end has it), and a click puts
 * it there. TableLinks keeps which end is being placed.
 */
class LinkTool implements VttToolHandler {
  constructor(
    private readonly ctx: VttToolContext,
    private readonly links: TableLinks,
  ) {
    links.clearPreview = () => ctx.preview.clear();
  }

  down(): void {
    // placed on release, as a click
  }

  move(pointer: VttToolPointer): void {
    this.hover(pointer);
  }

  up(pointer: VttToolPointer): void {
    this.links.place(pointer.cells);
    if (this.links.placing()) this.hover(pointer);
    else this.ctx.preview.clear();
  }

  cancel(): void {
    this.ctx.preview.clear();
  }

  hover(pointer: VttToolPointer): void {
    this.ctx.setCursor('crosshair');
    const preview = this.links.previewAt(pointer.cells);
    const scene = this.ctx.scene();
    if (!preview || !scene) {
      this.ctx.preview.clear();
      return;
    }
    const cells = [preview.cell];
    const route = { kind: 'steps' as const, cells, straight: 0, diagonal: 0 };
    const labelAt = {
      x: scene.gridOffset.x + (preview.cell.x + 1) * scene.cellPx,
      y: scene.gridOffset.y + (preview.cell.y + 1) * scene.cellPx,
    };
    const label = preview.warning ? `${preview.label}: ${preview.warning}` : preview.label;
    const extras = preview.warning ? { blocked: cells, labelAt } : { labelAt };
    this.ctx.preview.show(route, preview.warning ? [] : cells, [], label, extras);
  }
}

/** The link tool for VTT_TOOLS, placing TableLinks' ends */
export function linkTool(links: TableLinks): VttToolFactory {
  return { id: LINK_TOOL, create: (ctx) => new LinkTool(ctx, links) };
}
