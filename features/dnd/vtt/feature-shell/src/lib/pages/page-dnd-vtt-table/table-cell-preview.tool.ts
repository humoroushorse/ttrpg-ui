import { Cell, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '@ttrpg-ui/shared/vtt/ui';
import { LINK_TOOL, TableLinks } from './table-links';
import { SUMMON_TOOL, TableSummons } from './table-summons';

interface CellPreview {
  cells: Cell[];
  label: string;
  blocked: boolean;
}

interface CellPreviewSource {
  active(): boolean;
  previewAt(at: Cell): CellPreview | null;
  place(at: Cell): void;
}

/** The cells something would cover lit under the pointer, red with a cross where it can't go; a click puts it there */
class CellPreviewTool implements VttToolHandler {
  constructor(
    private readonly ctx: VttToolContext,
    private readonly source: CellPreviewSource,
  ) {}

  down(): void {
    // placed on release, as a click
  }

  move(pointer: VttToolPointer): void {
    this.hover(pointer);
  }

  up(pointer: VttToolPointer): void {
    this.source.place(pointer.cells);
    if (this.source.active()) this.hover(pointer);
    else this.ctx.preview.clear();
  }

  cancel(): void {
    this.ctx.preview.clear();
  }

  hover(pointer: VttToolPointer): void {
    this.ctx.setCursor('crosshair');
    const preview = this.source.previewAt(pointer.cells);
    const scene = this.ctx.scene();
    if (!preview || !scene) {
      this.ctx.preview.clear();
      return;
    }
    const { cells, label, blocked } = preview;
    const route = { kind: 'steps' as const, cells, straight: 0, diagonal: 0 };
    const last = cells[cells.length - 1];
    const labelAt = {
      x: scene.gridOffset.x + (last.x + 1) * scene.cellPx,
      y: scene.gridOffset.y + (last.y + 1) * scene.cellPx,
    };
    this.ctx.preview.show(route, blocked ? [] : cells, [], label, blocked ? { blocked: cells, labelAt } : { labelAt });
  }
}

function cellPreviewTool(id: VttToolId, source: CellPreviewSource): VttToolFactory {
  return { id, create: (ctx) => new CellPreviewTool(ctx, source) };
}

export function linkTool(links: TableLinks): VttToolFactory {
  return cellPreviewTool(LINK_TOOL, {
    active: () => !!links.placing(),
    previewAt: (at) => {
      const preview = links.previewAt(at);
      if (!preview) return null;
      const label = preview.warning ? `${preview.label}: ${preview.warning}` : preview.label;
      return { cells: [preview.cell], label, blocked: !!preview.warning };
    },
    place: (at) => links.place(at),
  });
}

export function summonTool(summons: TableSummons): VttToolFactory {
  return cellPreviewTool(SUMMON_TOOL, {
    active: () => !!summons.summoning(),
    previewAt: (at) => {
      const preview = summons.previewAt(at);
      return preview && { cells: preview.cells, label: summons.describe(preview), blocked: !!preview.warning };
    },
    place: (at) => summons.place(at),
  });
}
