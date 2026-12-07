import { Cell } from '@ttrpg-ui/shared/vtt/models';
import { sameCell } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';
import { previewRoute } from './route-preview';

/** Press and drag to measure, priced by the game; only this viewer sees it. Waypoints come later */
class MeasureTool implements VttToolHandler {
  private waypoints: Cell[] | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    const geometry = this.ctx.geometry();
    if (!geometry) return;
    const at = geometry.measureAt(pointer.cells);
    this.waypoints = [at, at];
    previewRoute(this.ctx, this.waypoints, geometry.measureSize);
  }

  move(pointer: VttToolPointer): void {
    const geometry = this.ctx.geometry();
    const waypoints = this.waypoints;
    if (!geometry || !waypoints) return;
    const at = geometry.measureAt(pointer.cells);
    if (sameCell(at, waypoints[waypoints.length - 1])) return;
    waypoints[waypoints.length - 1] = at;
    previewRoute(this.ctx, waypoints, geometry.measureSize);
  }

  up(): void {
    this.cancel();
  }

  cancel(): void {
    this.waypoints = null;
    this.ctx.preview.clear();
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }
}

export const measureTool: VttToolFactory = { id: 'measure', create: (ctx) => new MeasureTool(ctx) };
