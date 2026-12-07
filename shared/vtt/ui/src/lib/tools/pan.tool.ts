import { VttPoint } from '@ttrpg-ui/shared/vtt/models';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** Drag to move the view. Right or middle drag, and two fingers, pan with any tool */
class PanTool implements VttToolHandler {
  private last: VttPoint | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    this.last = pointer.screen;
    this.ctx.setCursor('grabbing');
  }

  move(pointer: VttToolPointer): void {
    if (!this.last) return;
    this.ctx.panBy(pointer.screen.x - this.last.x, pointer.screen.y - this.last.y);
    this.last = pointer.screen;
  }

  up(): void {
    this.cancel();
  }

  cancel(): void {
    this.last = null;
    this.ctx.setCursor('grab');
  }

  hover(): void {
    if (!this.last) this.ctx.setCursor('grab');
  }
}

export const panTool: VttToolFactory = { id: 'pan', create: (ctx) => new PanTool(ctx) };
